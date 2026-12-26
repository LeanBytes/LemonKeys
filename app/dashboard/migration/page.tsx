import { redirect } from "next/navigation";
import { one } from "@/components/ui";
import { requireTenant } from "@/lib/auth";
import { onboarding, OnboardingPage } from "../onboarding";

export const metadata = { title: "Migration", robots: { index: false } };
export const maxDuration = 800; // a large Lemon Squeezy import takes minutes

// Everything about moving off Lemon Squeezy, also after the last step: the import and its sync, checking a key, the app
// update, and selling new keys.
export default async function Migration({ searchParams }: PageProps<"/dashboard/migration">) {
  const t = await requireTenant();
  const o = await onboarding(t);
  if (o.fresh) redirect("/dashboard");
  return <OnboardingPage o={o} msg={one((await searchParams).msg)} />;
}
