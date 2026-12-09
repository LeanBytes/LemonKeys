"use client";

import { useActionState } from "react";
import { checkKey } from "./actions";

const show = (v: unknown) => (v === undefined ? "–" : typeof v === "string" ? v : JSON.stringify(v));

// Paste a key: does an app get the same answer from LemonKeys as from Lemon Squeezy?
export function CheckKey() {
  const [result, action, pending] = useActionState(checkKey, null);
  return (
    <form action={action} className="space-y-3">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <label className="label" htmlFor="check-key">
            License key
          </label>
          <a href="https://app.lemonsqueezy.com/licenses" target="_blank" rel="noreferrer" className="link text-sm">
            Copy one from Lemon Squeezy ↗
          </a>
        </div>
        <div className="flex gap-3">
          <input
            id="check-key"
            name="license_key"
            defaultValue={result?.key}
            required
            autoComplete="off"
            spellCheck={false}
            data-1p-ignore
            data-lpignore="true"
            className="input font-mono"
          />
          <button className="btn" disabled={pending}>
            {pending ? "Comparing…" : "Compare"}
          </button>
        </div>
      </div>
      <div role="status">
        {result && "error" in result && <p className="text-sm text-red-700">{result.error}</p>}
        {result && "diffs" in result && result.diffs.length === 0 && <p className="text-sm">Same answer as Lemon Squeezy.</p>}
        {result && "diffs" in result && result.diffs.length > 0 && (
          <div className="overflow-x-auto">
            <p className="text-sm text-red-700">Different answers:</p>
            <table className="mt-2 w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-1 pr-4 font-normal">Field</th>
                  <th className="py-1 pr-4 font-normal">Lemon Squeezy</th>
                  <th className="py-1 font-normal">LemonKeys</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {result.diffs.map((d) => (
                  <tr key={d.field} className="border-t border-zinc-100">
                    <td className="py-1 pr-4">{d.field}</td>
                    <td className="py-1 pr-4 break-all">{show(d.a)}</td>
                    <td className="py-1 break-all">{show(d.b)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </form>
  );
}
