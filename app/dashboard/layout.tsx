import { cookies } from "next/headers";
import Link from "next/link";
import { LogoMark } from "@/components/ui";
import { requireTenant } from "@/lib/auth";
import { START_COOKIE } from "@/lib/site";
import { signOut } from "./actions";
import { migrates } from "./onboarding";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const migrating = migrates(await requireTenant(), (await cookies()).get(START_COOKIE)?.value);
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <nav className="mx-auto flex max-w-5xl items-center gap-4 px-6 py-3 text-sm sm:gap-6">
          {/* On phones only the mark shows, so the menu fits on one line. */}
          <Link href="/dashboard" className="shrink-0 max-sm:w-5 max-sm:overflow-hidden">
            <LogoMark />
          </Link>
          <Link href="/dashboard">Overview</Link>
          {migrating && <Link href="/dashboard/migration">Migration</Link>}
          <Link href="/dashboard/keys">Keys</Link>
          <Link href="/docs">Docs</Link>
          <Link href="/dashboard/settings">Settings</Link>
          <form action={signOut} className="ml-auto">
            <button className="text-zinc-500 hover:text-zinc-900">Sign out</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </div>
  );
}
