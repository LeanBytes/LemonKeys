"use client";

import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, type ComponentProps } from "react";

type Props = Omit<ComponentProps<"select">, "value" | "defaultValue" | "onChange"> & { name: string; value: string };

// A filter's dropdown for the URL parameter `name`. It always shows `value`, the filter the page was rendered with,
// so it can't fall out of step with the list after Back, a link or a browser restoring old form values. Picking an
// option updates the list in place, without a page reload: focus stays here, and keyboard users can step through options.
export function FilterSelect({ name, value, ...props }: Props) {
  const router = useRouter();
  const [shown, show] = useOptimistic(value);
  return (
    <select
      {...props}
      name={name}
      value={shown}
      onChange={(e) => {
        const v = e.target.value;
        const url = new URL(location.href);
        if (v) url.searchParams.set(name, v);
        else url.searchParams.delete(name);
        url.searchParams.delete("page");
        startTransition(() => {
          show(v);
          router.push(url.pathname + url.search, { scroll: false });
        });
      }}
    />
  );
}
