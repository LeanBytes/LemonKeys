// Lemon Squeezy-compatible License API: clients switch api.lemonsqueezy.com for this host and keep their code.
import { ACTIONS, handleLicenseRequest, type Action } from "@/lib/license-api";

// Same CORS headers api.lemonsqueezy.com sends, so browser and Electron clients keep working.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, X-CSRF-TOKEN",
  "Access-Control-Max-Age": "86400",
};

// LS accepts form-encoded and JSON bodies (and query params), and trims every value.
async function readInput(req: Request) {
  const text = await req.text();
  let body: Record<string, unknown> = {};
  if (text.trimStart().startsWith("{")) {
    try {
      body = JSON.parse(text);
    } catch {}
  } else {
    body = Object.fromEntries(new URLSearchParams(text));
  }
  const all = { ...Object.fromEntries(new URL(req.url).searchParams), ...body };
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v == null ? "" : String(v).trim()]));
}

export async function POST(req: Request, ctx: RouteContext<"/v1/licenses/[action]">) {
  const { action } = await ctx.params;
  if (!ACTIONS.includes(action as Action)) return Response.json({ message: "Not Found" }, { status: 404, headers: CORS });
  try {
    const { status, body } = await handleLicenseRequest(action as Action, await readInput(req));
    return Response.json(body, { status, headers: CORS });
  } catch (e) {
    console.error("license api", action, e);
    return Response.json({ error: "Server Error" }, { status: 500, headers: CORS });
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(_req: Request, ctx: RouteContext<"/v1/licenses/[action]">) {
  const { action } = await ctx.params;
  return Response.json(
    { message: `The GET method is not supported for route v1/licenses/${action}. Supported methods: POST.` },
    { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } },
  );
}
