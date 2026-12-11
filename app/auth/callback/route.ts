// Hosted only: links from Supabase Auth emails (confirm sign-up, reset password) land here and become a session.
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { SIGNUPS_CLOSED, supabase } from "@/lib/auth";
import { sameSite } from "@/lib/redirect";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next") ?? "";
  const sb = await supabase();

  const { error } = code
    ? await sb.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await sb.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("missing code") };

  if (error) {
    // A failed GitHub sign-in also lands here, with ?error_code= and no code.
    const errorCode = url.searchParams.get("error_code");
    // Codes only, never the link's code or token. "pkce_code_verifier_not_found": a link opened in another browser than the
    // one that asked for it, which the token_hash email templates avoid (README: Deploy the hosted service).
    console.warn(`Sign-in link failed: ${(error as { code?: string }).code ?? errorCode ?? error.message}`);
    const msg = errorCode === "signup_disabled" ? SIGNUPS_CLOSED : "Error: sign-in didn't finish or the link has expired. Please try again.";
    return NextResponse.redirect(new URL(`/login?msg=${encodeURIComponent(msg)}`, url.origin));
  }
  return NextResponse.redirect(sameSite(next, url.origin));
}
