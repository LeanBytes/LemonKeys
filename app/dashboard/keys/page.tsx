import Link from "next/link";
import { FilterSelect } from "@/components/filter-select";
import { Flash, one } from "@/components/ui";
import { requireTenant } from "@/lib/auth";
import { q } from "@/lib/db";
import { searchKeys } from "@/lib/keys";
import { effectiveStatus } from "@/lib/license-api";
import { PROVIDERS } from "@/lib/sales";
import { IssueKey, products as productsOf } from "../parts";

export const metadata = { title: "Keys", robots: { index: false } };

const PAGE = 50;

const PILLS: Record<string, string> = {
  active: "bg-green-50 text-green-700",
  inactive: "bg-zinc-100 text-zinc-600",
  expired: "bg-amber-50 text-amber-800",
  disabled: "bg-red-50 text-red-700",
};
// Each customer keeps one color, picked from their email.
const AVATARS = ["bg-rose-500", "bg-orange-500", "bg-amber-500", "bg-lime-600", "bg-emerald-600", "bg-sky-500", "bg-indigo-500", "bg-fuchsia-500"];
const SOURCES: Record<string, string> = { lemonsqueezy: "Lemon Squeezy", manual: "Manual", ...PROVIDERS };

const avatar = (email: string) => AVATARS[[...email].reduce((h, c) => (h * 31 + c.codePointAt(0)!) % 9973, 0) % AVATARS.length];
const date = (d: Date) =>
  d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: d.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : "numeric",
    timeZone: "UTC",
  });

export default async function Keys({ searchParams }: PageProps<"/dashboard/keys">) {
  const t = await requireTenant();
  const sp = await searchParams;
  const search = one(sp.q).trim();
  const n = Number(one(sp.page));
  const page = Number.isSafeInteger(n) && n > 1 ? n : 1; // a hand-typed ?page=1.5 would break the query
  // The product names that have keys. By name, not ID: products added in the dashboard get one ID per variant.
  // ponytail: reads all of the seller's keys; add an index on (tenant_id, product_name) once sellers have 100k+ keys.
  const products = (
    await q<{ product_name: string }>(
      `select distinct product_name from license_keys where tenant_id = $1 and product_name <> '' order by 1`,
      [t.id],
    )
  ).map((p) => p.product_name);
  const product = products.includes(one(sp.product)) ? one(sp.product) : ""; // the dropdown can only show a listed one
  const labels = (
    await q<{ label: string }>("select distinct unnest(labels) as label from license_keys where tenant_id = $1 order by 1", [
      t.id,
    ])
  ).map((l) => l.label);
  const label = labels.includes(one(sp.label)) ? one(sp.label) : "";
  const rows = await searchKeys(t.id, search, product, (page - 1) * PAGE, PAGE + 1, label);
  const more = rows.length > PAGE;
  const catalog = await productsOf(t.id);
  const link = (p: number) => `/dashboard/keys?${new URLSearchParams({ q: search, product, label, page: String(p) })}`;

  return (
    <div className="space-y-6">
      <Flash msg={one(sp.msg)} />
      <h1 className="text-2xl font-bold">License keys</h1>
      <details>
        <summary className="btn-light w-fit cursor-pointer list-none">Issue a key</summary>
        <div className="card mt-3">
          <p className="muted mb-4">For support cases, giveaways or press.</p>
          <IssueKey products={catalog} />
        </div>
      </details>
      <form className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <input
            name="q"
            type="search"
            aria-label="Search keys"
            defaultValue={search}
            placeholder="Search by key, name, email or order number…"
            className="h-12 w-full rounded-xl border border-zinc-200 bg-white pr-4 pl-12 text-sm placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
          />
          <button aria-label="Search" className="absolute top-1/2 left-3 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-zinc-900">
            <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
              <circle cx="9" cy="9" r="6" />
              <path d="m17 17-3.5-3.5" />
            </svg>
          </button>
        </div>
        {products.length > 1 && (
          <FilterSelect
            name="product"
            value={product}
            aria-label="Product"
            autoComplete="off"
            className="h-12 rounded-xl border border-zinc-200 bg-white px-4 text-sm focus:border-zinc-900 focus:outline-none sm:w-56"
          >
            <option value="">All products</option>
            {products.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </FilterSelect>
        )}
        {labels.length > 1 && (
          <FilterSelect
            name="label"
            value={label}
            aria-label="Label"
            autoComplete="off"
            className="h-12 rounded-xl border border-zinc-200 bg-white px-4 text-sm focus:border-zinc-900 focus:outline-none sm:w-56"
          >
            <option value="">All labels</option>
            {labels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </FilterSelect>
        )}
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm whitespace-nowrap">
          <thead className="border-b border-zinc-200 text-left text-zinc-500">
            <tr>
              {["Key", "Created", "Status", "Customer", "Product", "Activations"].map((h) => (
                <th key={h} className="px-4 py-3.5 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, PAGE).map((k) => {
              const status = effectiveStatus(k);
              const who = k.customer_name || k.customer_email;
              return (
                <tr key={k.id} className="border-b border-zinc-100 last:border-0 hover:bg-zinc-50">
                  <td className="px-4 py-3">
                    <Link href={`/dashboard/keys/${k.id}`} className="font-mono hover:underline">
                      {k.key.slice(0, 8)}…
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-zinc-600">{date(k.created_at)}</p>
                    <p className="text-xs text-zinc-500">{SOURCES[k.source] ?? k.source}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${PILLS[status]}`}>
                      {status === "active" && (
                        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m3.5 8.5 3 3 6-7" />
                        </svg>
                      )}
                      {status[0].toUpperCase() + status.slice(1)}
                    </span>
                    {k.test_mode && <span className="ml-1.5 rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-600">Test</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden
                        className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white ${avatar(k.customer_email)}`}
                      >
                        {([...who][0] ?? "?").toUpperCase()}
                      </span>
                      <div>
                        <p className="text-zinc-900">{who}</p>
                        {k.customer_name && <p className="text-xs text-zinc-500">{k.customer_email}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {k.product_name}
                    {k.variant_name && k.variant_name !== "Default" && <span className="text-zinc-500"> · {k.variant_name}</span>}
                    {k.labels?.length > 0 && <p className="text-xs text-zinc-500">{k.labels.join(", ")}</p>}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {k.usage} / {k.activation_limit ?? "∞"}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center whitespace-normal text-zinc-500">
                  {search ? (
                    <>
                      No {product ? `${product} keys` : "keys"} match “{search}”.
                    </>
                  ) : page > 1 ? (
                    "No more keys."
                  ) : (
                    <>
                      No keys yet. Import them from Lemon Squeezy on the{" "}
                      <Link href="/dashboard" className="underline">
                        overview
                      </Link>
                      .
                    </>
                  )}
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
