// Where to send a user after a sign-in link: `next` only if it stays on this site, so a crafted link can't forward a fresh
// session to another site. URL parsing, not a pattern: browsers read "/\evil.com" and "/<tab>/evil.com" as other hosts.
export function sameSite(next: string, origin: string, fallback = "/dashboard") {
  const url = URL.parse(next || fallback, origin);
  return url?.origin === origin ? url : new URL(fallback, origin);
}
