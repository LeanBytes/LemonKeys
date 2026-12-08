// Hosted only: links from Supabase Auth emails (confirm sign-up, reset password) land here and become a session.
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabase } from "@/lib/auth";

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

  if (error) return NextResponse.redirect(new URL(`/login?msg=${encodeURIComponent("Error: that link has expired. Please try again.")}`, url.origin));
  // Only same-site paths, so the link can't be turned into an open redirect.
  return NextResponse.redirect(new URL(/^\/(?!\/)/.test(next) ? next : "/dashboard", url.origin));
}
