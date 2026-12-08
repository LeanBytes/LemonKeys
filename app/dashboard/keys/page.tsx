import Link from "next/link";
import { day, one } from "@/components/ui";
import { requireTenant } from "@/lib/auth";
import { q } from "@/lib/db";
import { effectiveStatus } from "@/lib/license-api";

export const metadata = { title: "Keys", robots: { index: false } };

const PAGE = 50;

export default async function Keys({ searchParams }: PageProps<"/dashboard/keys">) {
  const t = await requireTenant();
  const sp = await searchParams;
  const search = one(sp.q).trim();
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const like = search.replace(/[\\%_]/g, "\\$&");
  const rows = await q(
    `select k.*, (select count(*) from instances i where i.license_key_id = k.id)::int as usage
     from license_keys k
     where k.tenant_id = $1 and ($2 = '' or k.key ilike $2 || '%' or k.customer_email ilike '%' || $2 || '%')
     order by k.created_at desc, k.id desc limit ${PAGE + 1} offset $3`,
    [t.id, like, (page - 1) * PAGE],
  );
  const more = rows.length > PAGE;
  const link = (p: number) => `/dashboard/keys?${new URLSearchParams({ q: search, page: String(p) })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">License keys</h1>
        <form className="flex gap-2">
          <input name="q" aria-label="Search keys" defaultValue={search} placeholder="Key or customer email" className="input w-72" />
          <button className="btn-light">Search</button>
        </form>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 text-left text-zinc-500">
            <tr>
              {["Key", "Product", "Customer", "Status", "Activations", "Source", "Created"].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, PAGE).map((k) => (
              <tr key={k.id} className="border-b border-zinc-100 last:border-0">
                <td className="px-4 py-3 font-mono">
                  <Link href={`/dashboard/keys/${k.id}`}>{k.key.slice(0, 8)}…</Link>
                </td>
                <td className="px-4 py-3">
                  {k.product_name} <span className="text-zinc-500">{k.variant_name}</span>
                </td>
                <td className="px-4 py-3">{k.customer_email}</td>
                <td className="px-4 py-3">{effectiveStatus(k)}</td>
                <td className="px-4 py-3">
                  {k.usage} / {k.activation_limit ?? "∞"}
                </td>
                <td className="px-4 py-3">{k.source}</td>
                <td className="px-4 py-3">{day(k.created_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                  No keys yet. Import them from Lemon Squeezy on the <Link href="/dashboard" className="underline">overview</Link>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link href={link(page - 1)}>← Newer</Link> : <span />}
        {more && <Link href={link(page + 1)}>Older →</Link>}
      </div>
    </div>
  );
}
