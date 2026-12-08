import Link from "next/link";
import { Logo } from "@/components/ui";
import { signOut } from "./actions";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <nav className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-3 text-sm">
          <Logo href="/dashboard" />
          <Link href="/dashboard">Overview</Link>
          <Link href="/dashboard/keys">Keys</Link>
          <Link href="/docs">Docs</Link>
          <form action={signOut} className="ml-auto">
            <button className="text-zinc-500 hover:text-zinc-900">Sign out</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </div>
  );
}
