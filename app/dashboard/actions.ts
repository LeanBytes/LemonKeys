"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { requireTenant, signOut as endSession, type Tenant } from "@/lib/auth";
import { assertPlan, checkoutUrl, isPlan, portalUrl, refreshStanding } from "@/lib/billing";
import { q } from "@/lib/db";
import {
  DEFAULT_BODY,
  DEFAULT_SUBJECT,
  emailKey,
  issueKey,
  type IssuedKey,
  LINKED_TWICE,
  type Product,
  updateProducts,
} from "@/lib/issuing";
import { buyerChange, labelsChange, updateKeyFields } from "@/lib/keys";
import { importFromLemonSqueezy, listStores, refreshInstances } from "@/lib/lemonsqueezy";
import { compareWithLemonSqueezy } from "@/lib/license-api";
import { connect, connectionsOf, disconnect, isProvider, PROVIDERS } from "@/lib/sales";
import { decrypt } from "@/lib/secrets";
import { START_COOKIE } from "@/lib/site";

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";
const str = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
const intOrNull = (v: string) => (v === "" ? null : Math.max(0, Math.trunc(Number(v)) || 0));

// Runs a mutation, then returns to the dashboard page the form was on (else, or with back = false, to `path`) with the
// outcome as a flash message.
async function act(path: string, fn: () => Promise<string | void>, back = true) {
  let msg: string;
  try {
    msg = (await fn()) ?? "Saved.";
  } catch (e) {
    unstable_rethrow(e);
    msg = (e as { code?: string }).code === "23505" ? "Error: that value is already used." : `Error: ${(e as Error).message}`;
  }
  const from = (await headers()).get("referer");
  const page = back && from && URL.canParse(from) ? new URL(from).pathname : "";
  redirect(`${page.startsWith("/dashboard") ? page : path}?msg=${encodeURIComponent(msg)}`);
}

// The first question for a new account: migrate from Lemon Squeezy, or start from scratch. Anything else asks again.
export async function chooseStart(fd: FormData) {
  const start = fd.get("start");
  const ok = start === "ls" || start === "fresh";
  const maxAge = ok ? 31_536_000 : 0;
  (await cookies()).set(START_COOKIE, ok ? start : "", { path: "/dashboard", maxAge, httpOnly: true, sameSite: "lax" });
  redirect("/dashboard");
}

async function saveEmailFields(t: Tenant, fd: FormData) {
  const supportEmail = str(fd, "support_email", 200);
  if (supportEmail && !/^\S+@\S+\.\S+$/.test(supportEmail)) throw new Error("The reply-to address isn't an email address.");
  // Untouched defaults are stored as null, so improvements to the default reach everyone.
  const subject = str(fd, "email_subject", 200);
  const body = str(fd, "email_body", 5000).replaceAll("\r\n", "\n");
  const [saved] = await q<Tenant>(
    `update tenants set store_name = nullif($2, ''), support_email = nullif($3, ''),
       email_subject = nullif($4, ''), email_body = nullif($5, '')
     where id = $1 returning *`,
    [
      t.id,
      str(fd, "store_name", 100),
      supportEmail,
      subject === DEFAULT_SUBJECT ? "" : subject,
      body === DEFAULT_BODY ? "" : body,
    ],
  );
  return saved;
}

export async function saveEmailSettings(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    await saveEmailFields(t, fd);
    return "Email settings saved.";
  });
}

// Saves, then sends the key email to the seller with their first product as sample data.
export async function sendTestEmail(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    const saved = await saveEmailFields(t, fd);
    const [p] = await q<Product>("select * from products where tenant_id = $1 order by id limit 1", [t.id]);
    const sample: IssuedKey = {
      id: 0,
      key: "38b1460a-5104-4067-a91d-77b872934d51",
      product_name: p?.product_name ?? "Example App",
      variant_name: p?.variant_name ?? "Default",
      activation_limit: p ? p.activation_limit : 3,
      expires_at: null,
      customer_name: "Jane Doe",
      customer_email: t.email,
      emailed_at: null,
    };
    return (await emailKey(sample, saved))
      ? `Saved, and sent a test email to ${t.email}.`
      : "Error: saved, but SMTP_URL isn't configured, so no email was sent.";
  });
}

// Import and re-sync are the same idempotent operation. The import form has a field per mode; "Sync now" has none and
// re-imports with every stored key (live and test mode), so both keep syncing. A pasted key's own mode decides where it's
// stored, and the checkbox whether it is.
export async function importLemonSqueezy(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    const pasted = fd.has("api_key_test") || fd.has("api_key_live");
    const apiKeys = pasted
      ? [str(fd, "api_key_test", 5000), str(fd, "api_key_live", 5000)].filter(Boolean)
      : [t.ls_api_key, t.ls_test_api_key].filter((k) => k !== null).map(decrypt);
    if (!apiKeys.length) throw new Error("Paste a Lemon Squeezy API key.");
    const keepSync = !pasted || fd.get("keep_sync") === "on";
    // The store picker, shown when the keys see more than one store: the shown stores that aren't ticked stay out.
    const shown = fd.getAll("shown").map(String);
    const ticked = new Set(fd.getAll("store").map(String));
    if (shown.length && !shown.some((id) => ticked.has(id))) throw new Error("Pick at least one store.");
    const skip = shown.length ? Object.fromEntries(shown.map((id) => [id, !ticked.has(id)])) : undefined;
    const rs: Awaited<ReturnType<typeof importFromLemonSqueezy>>[] = [];
    for (const apiKey of apiKeys) rs.push(await importFromLemonSqueezy(t.id, apiKey, appUrl(), keepSync, skip));
    const sum = (f: "keys" | "instances") => rs.reduce((n, r) => n + r[f], 0).toLocaleString("en");
    const sync = !keepSync
      ? " The Lemon Squeezy key was not stored."
      : rs.every((r) => r.webhooks)
        ? " Webhooks registered."
        : " Webhooks not registered: this instance has no public https URL yet.";
    const test = rs.filter((r) => r.testMode).reduce((n, r) => n + r.keys, 0);
    const inTest = test ? ` (${test.toLocaleString("en")} in test mode)` : "";
    // Sync now re-imports with the stored keys only: keys imported with "Keep syncing" off have none, so they need the API key again.
    const incomplete = rs.filter((r) => !r.orderDataComplete);
    const orders = !incomplete.length
      ? ""
      : incomplete.every((r) => r.kept)
        ? " Lemon Squeezy didn't send all order data: run Sync now again."
        : " Lemon Squeezy didn't send all order data: import the keys again with the API key.";
    return `Imported ${sum("keys")} keys${inTest} and ${sum("instances")} activations.${sync}${orders}`;
  });
}

// The stores the pasted API keys see, for the import form's store picker, ticked unless the seller left them out before.
// A key that fails adds none: the import then says why.
export async function lemonSqueezyStores(apiKeys: string[]) {
  const t = await requireTenant();
  const stores = new Map<string, { id: string; name: string; skip: boolean }>();
  for (const k of (Array.isArray(apiKeys) ? apiKeys : []).slice(0, 2)) {
    for (const s of await listStores(String(k).trim().slice(0, 5000)).catch(() => [])) {
      stores.set(s.id, { ...s, skip: t.ls_stores[s.id]?.skip === true });
    }
  }
  return [...stores.values()];
}

export async function disconnectLemonSqueezy() {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    await q("update tenants set ls_api_key = null, ls_test_api_key = null where id = $1", [t.id]);
    return "Lemon Squeezy disconnected. Imported keys keep working.";
  });
}

// Back to a new account: keys and their activations, products, connections and settings go; the login and plan stay.
// A webhook left in Lemon Squeezy is ignored without a stored key, and replaced when the seller connects again.
export async function deleteAllData(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    if (str(fd, "confirm") !== "delete") throw new Error("Type delete to confirm.");
    for (const c of await connectionsOf(t.id)) await disconnect(t.id, c.id);
    await q(
      `with k as (delete from license_keys where tenant_id = $1), p as (delete from products where tenant_id = $1)
       update tenants set store_name = null, support_email = null, email_subject = null, email_body = null, ls_api_key = null,
         ls_test_api_key = null, ls_synced_at = null, ls_stores = '{}', api_seen_at = null, key_checked_at = null
       where id = $1`,
      [t.id],
    );
    await refreshStanding(t.id);
    (await cookies()).set(START_COOKIE, "", { path: "/dashboard", maxAge: 0 }); // a new account starts with the first question
    return "Deleted all keys and settings.";
  }, false);
}

export async function connectPayments(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    await assertPlan(t.id);
    const provider = str(fd, "provider");
    if (!isProvider(provider)) throw new Error("Pick a payment provider.");
    const key = str(fd, "api_key", 300);
    if (!key) throw new Error(`Paste a ${PROVIDERS[provider]} API key.`);
    const secret = str(fd, "webhook_secret", 300);
    if (secret && !secret.startsWith("whsec_")) throw new Error("A webhook signing secret starts with whsec_.");
    const test = await connect(t.id, provider, key, secret, appUrl());
    return `${PROVIDERS[provider]}${test ? " (test mode)" : ""} connected. Now link your products.`;
  });
}

export async function disconnectPayments(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    const c = await disconnect(t.id, Number(str(fd, "id")));
    return `${c ? PROVIDERS[c.provider] : "Payment provider"} disconnected. Its checkouts no longer issue keys.`;
  });
}

const saleRefOf = (fd: FormData, field: string) => {
  const ref = str(fd, field, 100) || null;
  if (ref && !/^[\w-]+$/.test(ref)) throw new Error("Use the product's ID at your payment provider.");
  return ref;
};

// The product list has one form: every row's fields end in its product's id.
export async function saveProducts(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    const rows = fd.getAll("id").map((v) => {
      const id = Number(v);
      return {
        id,
        activation_limit: intOrNull(str(fd, `activation_limit_${id}`)),
        expires_after_days: intOrNull(str(fd, `expires_after_days_${id}`)),
        sale_ref: saleRefOf(fd, `sale_ref_${id}`),
      };
    });
    await updateProducts(t.id, rows);
    return "Products saved.";
  });
}

export async function addProduct(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    const saleRef = saleRefOf(fd, "sale_ref");
    const values = [t.id, intOrNull(str(fd, "activation_limit")), intOrNull(str(fd, "expires_after_days")), saleRef];
    const name = str(fd, "product_name", 200);
    if (!name) throw new Error("Product name is required.");
    await assertPlan(t.id);
    // Apps tell sellers apart by these IDs (keys are looked up across all sellers), so they must be unique across LemonKeys.
    // New products count from 10^9 + their row id: Lemon Squeezy's IDs, kept on import, are far below that and stop growing
    // with its shutdown. The store ID is the seller's existing one, or for a first product its own number.
    const added = await q(
      `insert into products (id, tenant_id, activation_limit, expires_after_days, sale_ref, product_name, variant_name, store_id, product_id, variant_id)
       select n, $1::text, $2::int, $3::int, $4::text, $5::text, $6::text,
         coalesce((select max(store_id) from products where tenant_id = $1), 1000000000 + n), 1000000000 + n, 1000000000 + n
       from (select nextval(pg_get_serial_sequence('products', 'id')) as n) s
       where not exists (select 1 from products where tenant_id = $1 and sale_ref = $4)
       returning id`,
      [...values, name, str(fd, "variant_name", 200) || "Default"],
    );
    if (!added.length) throw new Error(LINKED_TWICE);
    return "Product added.";
  });
}

export async function issueManualKey(fd: FormData) {
  const t = await requireTenant();
  await act("/dashboard", async () => {
    const email = str(fd, "email", 200);
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter the buyer's email address.");
    const [p] = await q<Product>("select * from products where tenant_id = $1 and id = $2", [t.id, Number(str(fd, "product"))]);
    if (!p) throw new Error("Pick a product.");
    await assertPlan(t.id);
    const [k] = await issueKey(p, { name: str(fd, "name", 200), email, source: "manual" });
    await refreshStanding(t.id);
    if (!fd.get("send")) return `Issued ${k.key} for ${email}.`;
    // The key exists either way; say so instead of reporting a bare error that invites a duplicate.
    const sent = await emailKey(k, t).catch((e: Error) => e.message);
    if (sent === true) return `Issued ${k.key} and emailed it to ${email}.`;
    return `Error: issued ${k.key} for ${email}, but the email wasn't sent (${sent || "SMTP_URL isn't configured"}).`;
  });
}

export async function updateKey(fd: FormData) {
  const t = await requireTenant();
  const id = Number(str(fd, "id"));
  await act(`/dashboard/keys/${id}`, async () => {
    await updateKeyFields(t.id, id, {
      disabled: fd.get("disabled") === "on",
      activationLimit: intOrNull(str(fd, "activation_limit")),
      ...buyerChange(fd),
      labels: labelsChange(fd),
    });
  });
}

export async function removeActivation(fd: FormData) {
  const t = await requireTenant();
  const id = Number(str(fd, "key_id"));
  await act(`/dashboard/keys/${id}`, async () => {
    await q(
      `delete from instances i using license_keys k
       where i.license_key_id = k.id and k.tenant_id = $1 and k.id = $2 and i.id = $3::uuid`,
      [t.id, id, str(fd, "instance")],
    );
    return "Activation removed.";
  });
}

export async function startCheckout(fd: FormData) {
  const t = await requireTenant();
  const plan = str(fd, "plan");
  if (!isPlan(plan)) redirect("/dashboard");
  let url: string;
  try {
    url = await checkoutUrl(t, plan, appUrl());
  } catch (e) {
    redirect(`/dashboard?msg=${encodeURIComponent(`Error: ${(e as Error).message}`)}`);
  }
  redirect(url);
}

export async function openBillingPortal() {
  const t = await requireTenant();
  if (!t.stripe_customer_id) redirect("/dashboard");
  redirect(await portalUrl(t.stripe_customer_id, appUrl()));
}

export async function signOut() {
  await endSession();
  redirect("/login");
}

export type KeyCheck = ({ error: string } | { diffs: { field: string; a: unknown; b: unknown }[] }) & { key: string };

// Compares one of the seller's keys with Lemon Squeezy's answer. A match ticks off "Check a key".
export async function checkKey(_prev: KeyCheck | null, fd: FormData): Promise<KeyCheck> {
  const t = await requireTenant();
  const key = str(fd, "license_key", 200);
  const [mine] = await q<{ ls_id: number | null; test_mode: boolean }>(
    "select ls_id, test_mode from license_keys where tenant_id = $1 and lower(key) = lower($2) and source = 'lemonsqueezy'",
    [t.id, key],
  );
  if (!mine) return { key, error: "This key wasn't imported from Lemon Squeezy. Import or sync again, then compare." };
  try {
    // Activations made on Lemon Squeezy since the last sync would otherwise show as a difference.
    const apiKey = mine.test_mode ? t.ls_test_api_key : t.ls_api_key;
    if (mine.ls_id && apiKey) await refreshInstances(t.id, decrypt(apiKey), mine.ls_id, 4000).catch(() => {});
    const diffs = await compareWithLemonSqueezy(key);
    if (!diffs.length) {
      await q("update tenants set key_checked_at = now() where id = $1", [t.id]);
      revalidatePath("/dashboard");
    }
    return { key, diffs };
  } catch (e) {
    unstable_rethrow(e);
    return { key, error: (e as Error).message };
  }
}
