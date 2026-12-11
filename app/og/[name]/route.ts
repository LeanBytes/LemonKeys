import { ogImage } from "@/lib/og";
import { SHARE, type ShareName } from "@/lib/site";

// Share images, rendered once at build time. Pages link them through shareImage() in lib/site.ts.
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(SHARE).map((name) => ({ name }));

export async function GET(_request: Request, { params }: RouteContext<"/og/[name]">) {
  return ogImage((await params).name as ShareName);
}
