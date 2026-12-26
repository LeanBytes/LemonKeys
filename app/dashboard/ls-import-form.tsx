"use client";

import { useRef, useState, useTransition } from "react";
import { Submit } from "@/components/submit";
import { Ext, secret } from "@/components/ui";
import { importLemonSqueezy, lemonSqueezyStores } from "./actions";

type Store = Awaited<ReturnType<typeof lemonSqueezyStores>>[number];

// A Lemon Squeezy API key sees one mode only: one field per mode, each optional. The key's own mode decides where it's
// stored, so a key pasted into the wrong field still lands right. The first Import asks which stores the keys see: with
// more than one, each gets a checkbox, and the next Import takes the ticked ones.
export function LsImportForm({ test = true, live = true }: { test?: boolean; live?: boolean }) {
  const [stores, setStores] = useState<Store[]>([]);
  const asked = useRef(false); // for the keys in the fields now
  const [, start] = useTransition();
  const field = (mode: "test" | "live", label: string) => (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <label className="label" htmlFor={`ls-${mode}`}>
          {label}
        </label>
        {(mode === "test" || !test) && <Ext href="https://app.lemonsqueezy.com/settings/api">Create API keys in Lemon Squeezy</Ext>}
      </div>
      <input id={`ls-${mode}`} name={`api_key_${mode}`} {...secret} required={false} placeholder={`${mode === "test" ? "Test" : "Live"}-mode API key`} />
    </div>
  );
  return (
    <form
      action={importLemonSqueezy}
      className="space-y-4"
      onChange={(e) => {
        if (!(e.target as Element).getAttribute("name")?.startsWith("api_key_")) return; // other keys may see other stores
        asked.current = false;
        setStores([]);
      }}
      onSubmit={(e) => {
        if (asked.current) return;
        // Starting a transition here keeps the button busy while the stores load.
        e.preventDefault();
        const form = e.currentTarget;
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const fd = new FormData(form);
        const keys = ["api_key_test", "api_key_live"].map((k) => String(fd.get(k) ?? "")).filter((k) => k.trim());
        start(async () => {
          const found = await lemonSqueezyStores(keys);
          asked.current = true;
          if (found.length > 1) setStores(found);
          else form.requestSubmit(submitter);
        });
      }}
    >
      {test && field("test", "Keys in test mode?")}
      {live && field("live", "Keys in live mode?")}
      {stores.length > 1 && (
        <fieldset className="space-y-1">
          <legend className="label">Stores to import</legend>
          {stores.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm text-zinc-700">
              <input type="hidden" name="shown" value={s.id} />
              <input type="checkbox" name="store" value={s.id} defaultChecked={!s.skip} />
              {s.name}
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex items-start gap-2 text-sm text-zinc-700">
        <input type="checkbox" name="keep_sync" defaultChecked className="mt-1" />
        <span>
          Keep syncing new keys until Lemon Squeezy shuts down. Only the last login you import from keeps syncing, one for live and
          one for test mode. API keys are stored encrypted and deleted after April 30, 2027.
        </span>
      </label>
      <Submit busy="Importing…">Import keys</Submit>
    </form>
  );
}
