// Hosted only: refreshes an expired Supabase session before dashboard pages render, and writes the new cookies.
// Required by @supabase/ssr, because Server Components can't set cookies themselves.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  if (!process.env.SUPABASE_URL) return NextResponse.next(); // self-hosted: owner cookie, nothing to refresh
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

// Never on the License API or the website: only where a signed-in seller is expected.
export const config = { matcher: ["/dashboard/:path*", "/reset-password"] };
