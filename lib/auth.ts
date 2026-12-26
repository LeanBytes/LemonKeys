// Hosted (SUPABASE_URL set): Supabase Auth, any number of sellers.
// Self-hosted: exactly one owner, who signs in with OWNER_PASSWORD. No users table, no sign-up, no auth emails.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { q } from "./db";

export const hosted = !!process.env.SUPABASE_URL;
// Supabase Auth refuses new accounts with the error code signup_disabled while sign-ups are off.
export const SIGNUPS_CLOSED = "Error: LemonKeys isn't taking new sign-ups yet. Please check back soon.";
const OWNER_ID = "owner";
const OWNER_COOKIE = "lk_owner";
const OWNER_SESSION_DAYS = 30;

// One client per request. Server Components can't write cookies; proxy.ts refreshes the session for them.
export async function supabase() {
  const store = await cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {}
      },
    },
  });
}

const sha256 = (s: string) => createHash("sha256").update(s).digest();

export function ownerPasswordProblem() {
  return (process.env.OWNER_PASSWORD ?? "").length >= 12 ? null : "OWNER_PASSWORD must be set to at least 12 characters.";
}

// The owner cookie is "expiry.signature". The signing key comes from ENCRYPTION_KEY, and OWNER_PASSWORD is part of
// the signed data, so changing the password signs out every session.
function ownerSignature(expires: number) {
  const key = createHmac("sha256", process.env.ENCRYPTION_KEY ?? "").update("owner-session").digest();
  return createHmac("sha256", key).update(`${expires}:${process.env.OWNER_PASSWORD ?? ""}`).digest("hex");
}

function ownerSignedIn(cookie: string | undefined) {
  if (!cookie || ownerPasswordProblem()) return false;
  const [expires, signature = ""] = cookie.split(".");
  const expected = ownerSignature(Number(expires));
  return (
    Number(expires) > Date.now() &&
    signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  );
}

export async function signInOwner(password: string) {
  const problem = ownerPasswordProblem();
  if (problem) throw new Error(problem);
  if (!timingSafeEqual(sha256(password), sha256(process.env.OWNER_PASSWORD!))) {
    // ponytail: a flat delay slows guessing; add per-IP limits (or the Vercel/Cloudflare firewall) if it gets attacked
    await new Promise((r) => setTimeout(r, 1000));
    throw new Error("Wrong password.");
  }
  const expires = Date.now() + OWNER_SESSION_DAYS * 86_400_000;
  (await cookies()).set(OWNER_COOKIE, `${expires}.${ownerSignature(expires)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: OWNER_SESSION_DAYS * 86_400,
  });
}

// The Supabase project's GitHub sign-in and sign-up switches, asked once every 5 minutes. Unreachable: GitHub off, sign-ups
// open, so the page offers what certainly exists and Supabase still refuses closed sign-ups.
let settings: { at: number; github: boolean; signups: boolean } | null = null;
export async function authSettings() {
  if (!hosted) return { github: false, signups: false };
  if (settings && Date.now() - settings.at < 300_000) return settings;
  let github = false;
  let signups = true;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY! },
      signal: AbortSignal.timeout(3000),
    });
    const json = await res.json();
    github = json.external?.github === true;
    signups = json.disable_signup !== true;
  } catch {}
  settings = { at: Date.now(), github, signups };
  return settings;
}

export async function signOut() {
  if (hosted) await (await supabase()).auth.signOut();
  else (await cookies()).delete(OWNER_COOKIE);
}

export async function currentUser(): Promise<{ id: string; email: string } | null> {
  if (hosted) {
    const { data } = await (await supabase()).auth.getUser(); // verified with Supabase Auth, not just decoded
    return data.user ? { id: data.user.id, email: data.user.email ?? "" } : null;
  }
  return ownerSignedIn((await cookies()).get(OWNER_COOKIE)?.value) ? { id: OWNER_ID, email: "" } : null;
}

export type Tenant = {
  id: string;
  email: string;
  store_name: string | null;
  support_email: string | null;
  plan: string;
  plan_status: string | null;
  stripe_customer_id: string | null;
  grace_ends_at: Date | null;
  ls_api_key: string | null; // live mode
  ls_test_api_key: string | null;
  ls_webhook_secret: string;
  ls_synced_at: Date | null;
  ls_stores: Record<string, { name?: string; skip?: boolean }>; // see Stores in lib/lemonsqueezy.ts
  email_subject: string | null;
  email_body: string | null;
  api_seen_at: Date | null;
  key_checked_at: Date | null;
  created_at: Date;
};

export async function requireTenant(): Promise<Tenant> {
  const user = await currentUser();
  if (!user) redirect("/login");
  let [t] = await q(
    `with ins as (insert into tenants (id) values ($1) on conflict (id) do nothing returning *)
     select * from ins union all select * from tenants where id = $1 limit 1`,
    [user.id],
  );
  // A new account's first page calls this twice at once (layout and page). The call that loses the insert waits for the
  // other one's row, but its statement's snapshot predates that row: read it again.
  if (!t) [t] = await q("select * from tenants where id = $1", [user.id]);
  if (user.email && t.email !== user.email) await q("update tenants set email = $2 where id = $1", [user.id, user.email]);
  return { ...t, email: user.email };
}
