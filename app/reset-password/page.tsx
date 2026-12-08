import { redirect } from "next/navigation";
import { Flash, Logo, one } from "@/components/ui";
import { currentUser, hosted, supabase } from "@/lib/auth";

export const metadata = { title: "Reset password", robots: { index: false } };

const field = (fd: FormData, key: string) => String(fd.get(key) ?? "");

async function requestReset(fd: FormData) {
  "use server";
  // The emailed link signs the user in through /auth/callback and comes back here to set a new password.
  await (await supabase()).auth.resetPasswordForEmail(field(fd, "email"), {
    redirectTo: `${process.env.APP_URL ?? "http://localhost:3000"}/auth/callback?next=/reset-password`,
  });
  // Same answer either way: don't reveal which emails have accounts.
  redirect(`/reset-password?msg=${encodeURIComponent("If that account exists, a reset link is on its way.")}`);
}

async function setPassword(fd: FormData) {
  "use server";
  const { error } = await (await supabase()).auth.updateUser({ password: field(fd, "password") });
  if (error) redirect(`/reset-password?msg=${encodeURIComponent(`Error: ${error.message}`)}`);
  redirect(`/dashboard?msg=${encodeURIComponent("Password updated.")}`);
}

export default async function ResetPassword({ searchParams }: PageProps<"/reset-password">) {
  const msg = one((await searchParams).msg);
  const signedIn = hosted && (await currentUser());
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <Logo />
      <div className="mt-10">
        <Flash msg={msg} />
      </div>
      {!hosted ? (
        <div className="card space-y-2">
          <h1 className="text-lg font-semibold">Forgot the owner password?</h1>
          <p className="text-sm text-zinc-700">
            Self-hosted LemonKeys has one owner password: change <code>OWNER_PASSWORD</code> in its environment and restart. That also
            signs out every open session.
          </p>
        </div>
      ) : (
        <form action={signedIn ? setPassword : requestReset} className="card space-y-3">
          <h1 className="text-lg font-semibold">{signedIn ? "Choose a new password" : "Reset your password"}</h1>
          <label className="label">
            {signedIn ? "New password" : "Email"}
            <input
              name={signedIn ? "password" : "email"}
              type={signedIn ? "password" : "email"}
              required
              minLength={signedIn ? 8 : undefined}
              autoComplete={signedIn ? "new-password" : "email"}
              className="input mt-1"
            />
          </label>
          <button className="btn w-full">{signedIn ? "Save password" : "Send reset link"}</button>
        </form>
      )}
    </main>
  );
}
