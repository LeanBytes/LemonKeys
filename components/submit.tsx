"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Action = (fd: FormData) => Promise<void>;

// A form's submit button. While the server action runs, the form's buttons are locked and the clicked one spins.
export function Submit({
  children,
  busy,
  className = "btn",
  formAction,
}: {
  children: ReactNode;
  busy?: string; // label while running, e.g. "Importing…"
  className?: string;
  formAction?: Action;
}) {
  const id = useId();
  const { pending, data, action } = useFormStatus();
  // Which button was clicked: one with its own formAction is known by that action (React leaves it out of the form data),
  // the others by their name and value in the form data.
  const spinning = pending && (formAction ? action === formAction : data?.get("submitter") === id);
  const who = formAction ? { formAction } : { name: "submitter", value: id };
  return (
    <button {...who} disabled={pending} className={className}>
      {spinning && (
        <span aria-hidden className="inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {spinning && busy ? busy : children}
    </button>
  );
}

// A filter's dropdown: picking an option submits its form.
export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
