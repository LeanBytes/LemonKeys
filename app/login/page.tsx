import Link from "next/link";
import { redirect } from "next/navigation";
import { Flash, Logo, one } from "@/components/ui";
import { authSettings, currentUser, hosted, ownerPasswordProblem, signInOwner, SIGNUPS_CLOSED, supabase } from "@/lib/auth";

export const metadata = { title: "Sign in", robots: { index: false } };

const back = (msg: string): never => redirect(`/login?msg=${encodeURIComponent(msg)}`);
const field = (fd: FormData, key: string) => String(fd.get(key) ?? "");

// Self-hosted: the single owner password from the environment.
async function ownerSignIn(fd: FormData) {
  "use server";
  try {
    await signInOwner(field(fd, "password"));
  } catch (e) {
    back(`Error: ${(e as Error).message}`);
  }
  redirect("/dashboard");
}

// Hosted: Supabase Auth.
async function signIn(fd: FormData) {
  "use server";
  const { error } = await (await supabase()).auth.signInWithPassword({ email: field(fd, "email"), password: field(fd, "password") });
  if (error) back(`Error: ${error.message}`);
  redirect("/dashboard");
}

async function githubSignIn() {
  "use server";
  const { data, error } = await (await supabase()).auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: `${process.env.APP_URL ?? "http://localhost:3000"}/auth/callback` },
  });
  if (data.url && !error) redirect(data.url);
  back(`Error: ${error?.message ?? "GitHub sign-in isn't available right now."}`);
}

async function signUp(fd: FormData) {
  "use server";
  const { data, error } = await (await supabase()).auth.signUp({
    email: field(fd, "email"),
    password: field(fd, "password"),
    options: { emailRedirectTo: `${process.env.APP_URL ?? "http://localhost:3000"}/auth/callback` },
  });
  if (error) back(error.code === "signup_disabled" ? SIGNUPS_CLOSED : `Error: ${error.message}`);
  if (!data.session) back("Almost done: confirm your email address with the link we just sent you.");
  redirect("/dashboard");
}

function Field({ name, type, autoComplete }: { name: string; type: string; autoComplete: string }) {
  return (
    <label className="label">
      {name === "email" ? "Email" : "Password"}
      <input name={name} type={type} required minLength={type === "password" ? 8 : undefined} autoComplete={autoComplete} className="input mt-1" />
    </label>
  );
}

export default async function Login({ searchParams }: PageProps<"/login">) {
  if (await currentUser()) redirect("/dashboard");
  const msg = one((await searchParams).msg);

  if (!hosted) {
    const problem = ownerPasswordProblem();
    return (
      <main className="mx-auto max-w-md px-6 py-16">
        <Logo />
        <div className="mt-10">
          <Flash msg={problem ? `Error: ${problem} Set it in your environment and restart LemonKeys.` : msg} />
        </div>
        <form action={ownerSignIn} className="card space-y-3">
          <h1 className="text-lg font-semibold">Sign in to your LemonKeys</h1>
          <Field name="password" type="password" autoComplete="current-password" />
          <button className="btn w-full">Sign in</button>
          <p className="muted">This instance has one owner. The password is OWNER_PASSWORD in its environment.</p>
        </form>
      </main>
    );
  }

  const { github, signups } = await authSettings();
  const forms: [string, (fd: FormData) => Promise<void>, string, string][] = [["Sign in", signIn, "current-password", "Sign in"]];
  if (signups) forms.push(["Create an account", signUp, "new-password", "Create account"]);
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <Logo />
      <div className="mt-10">
        <Flash msg={msg} />
      </div>
      {!signups && (
        <p className="mb-8 rounded-lg bg-lemon-50 px-4 py-3 text-sm ring-1 ring-lemon-200">
          LemonKeys isn&apos;t open for new accounts yet. Existing accounts sign in below. Need it now?{" "}
          <Link href="/docs/self-hosting" className="underline">
            Self-host it for free
          </Link>
          .
        </p>
      )}
      {github && (
        <form action={githubSignIn} className="mb-8">
          <button className="btn w-full">Continue with GitHub</button>
          <p className="muted mt-6 text-center">or with email</p>
        </form>
      )}
      <div className={`grid gap-6 ${signups ? "sm:grid-cols-2" : "max-w-md"}`}>
        {forms.map(([title, action, autoComplete, cta]) => (
          <form key={title} action={action} className="card space-y-3">
            <h1 className="text-lg font-semibold">{title}</h1>
            <Field name="email" type="email" autoComplete="email" />
            <Field name="password" type="password" autoComplete={autoComplete} />
            <button className="btn w-full">{cta}</button>
          </form>
        ))}
      </div>
      <p className="muted mt-6">
        <Link href="/reset-password" className="underline">
          Forgot your password?
        </Link>
      </p>
      <p className="muted mt-6">
        By continuing, you agree to the{" "}
        <Link href="/terms" className="underline">
          terms
        </Link>{" "}
        and the{" "}
        <Link href="/dpa" className="underline">
          data processing agreement
        </Link>
        . See the{" "}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>
        .
      </p>
    </main>
  );
}
