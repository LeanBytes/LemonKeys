import Link from "next/link";
import { notFound } from "next/navigation";
import { Submit } from "@/components/submit";
import { day, Flash, one } from "@/components/ui";
import { requireTenant } from "@/lib/auth";
import { q } from "@/lib/db";
import { effectiveStatus } from "@/lib/license-api";
import { removeActivation, updateKey } from "../../actions";

export const metadata = { title: "License key", robots: { index: false } };

export default async function KeyPage({ params, searchParams }: PageProps<"/dashboard/keys/[id]">) {
  const t = await requireTenant();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound(); // a hand-typed /keys/1.5 would break the query
  const msg = one((await searchParams).msg);
  const [k] = await q("select * from license_keys where tenant_id = $1 and id = $2", [t.id, id]);
  if (!k) notFound();
  const instances = await q("select * from instances where license_key_id = $1 order by created_at", [k.id]);
  // Keys imported before order data existed have none until a sync or a new import fills it in.
  const order = k.ls_record?.order?.attributes;
  const facts: [string, string][] = [
    ["Status", effectiveStatus({ ...k, usage: instances.length }) + (k.test_mode ? " (test mode)" : "")],
    ["Product", `${k.product_name} · ${k.variant_name}`],
    ["IDs (store / product / variant)", `${k.store_id} / ${k.product_id} / ${k.variant_id}`],
    ["Customer", `${k.customer_name} <${k.customer_email}>`],
    ...(k.source === "lemonsqueezy"
      ? ([
          ["Order", order ? `#${order.order_number}` : "Not synced yet"],
          ["Purchased", order ? day(new Date(order.created_at)) : "Not synced yet"],
        ] as [string, string][])
      : []),
    ["Source", k.source + (k.ls_id ? ` (Lemon Squeezy id ${k.ls_id})` : "")],
    ["Created", day(k.created_at)],
    ["Expires", k.expires_at ? day(k.expires_at) : "never"],
  ];

  return (
    <div className="space-y-6">
      <Flash msg={msg} />
      <Link href="/dashboard/keys" className="text-sm text-zinc-500">
        ← All keys
      </Link>
      <h1 className="break-all font-mono text-xl font-bold">{k.key}</h1>
      <dl className="card grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-zinc-500">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <form action={updateKey} className="card flex flex-wrap items-end gap-4">
        <input type="hidden" name="id" value={k.id} />
        {/* What the page showed: the save changes a buyer's name or email only when the seller changed it here. */}
        <input type="hidden" name="original_customer_name" value={k.customer_name} />
        <input type="hidden" name="original_customer_email" value={k.customer_email} />
        <input type="hidden" name="original_labels" value={(k.labels ?? []).join(", ")} />
        <label className="text-xs text-zinc-500">
          Customer name
          <input name="customer_name" defaultValue={k.customer_name} className="input w-56" />
        </label>
        <label className="text-xs text-zinc-500">
          Customer email
          <input name="customer_email" inputMode="email" defaultValue={k.customer_email} className="input w-64" />
        </label>
        <label className="text-xs text-zinc-500">
          Labels, comma-separated
          <input name="labels" defaultValue={(k.labels ?? []).join(", ")} className="input w-64" />
        </label>
        <label className="text-xs text-zinc-500">
          Activation limit (blank = unlimited)
          <input name="activation_limit" type="number" min="1" defaultValue={k.activation_limit ?? ""} className="input w-48" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="disabled" defaultChecked={k.disabled} /> Disabled
        </label>
        <Submit className="btn-light">Save</Submit>
        {k.ls_id && (
          <p className="muted w-full">
            While Lemon Squeezy is connected, a sync overwrites the activation limit and Disabled. A name, email or labels you
            edit here stay.
          </p>
        )}
      </form>

      <section className="card">
        <h2 className="mb-3 font-semibold">Activations ({instances.length})</h2>
        <ul className="divide-y divide-zinc-100 text-sm">
          {instances.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {i.name} <span className="font-mono text-xs text-zinc-500">{i.id}</span>
              </span>
              <form action={removeActivation} className="flex items-center gap-3">
                <span className="muted">
                  {day(i.created_at)} · {i.source}
                </span>
                <input type="hidden" name="key_id" value={k.id} />
                <input type="hidden" name="instance" value={i.id} />
                <Submit className="inline-flex items-center gap-1.5 text-red-700 hover:underline disabled:opacity-60" busy="Deactivating…">
                  Deactivate
                </Submit>
              </form>
            </li>
          ))}
          {instances.length === 0 && <li className="py-2 text-zinc-500">Not activated yet.</li>}
        </ul>
      </section>
    </div>
  );
}
