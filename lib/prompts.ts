// Prompts sellers hand to their coding assistant (Claude Code, Cursor, Codex…). They contain no secrets: the License API
// needs none.

// Lemon Squeezy sellers: the assistant only changes a hostname and checks the result.
export function appPrompt(apiBase: string) {
  return `Migrate this app's license checks from Lemon Squeezy to LemonKeys.

1. Find every call to https://api.lemonsqueezy.com/v1/licenses/ (activate, validate and
   deactivate), including base-URL constants, environment files, config and tests.
2. Replace only the host with ${apiBase}. Paths, parameters, headers and response
   handling stay exactly as they are: the API is identical.
3. Don't change other Lemon Squeezy API calls (checkout, webhooks, anything that uses an
   API key). List them for me instead.
4. Check that the app compares meta.store_id, meta.product_id or meta.variant_id with its
   own values, and that it requires "valid": true and "activated": true: answers for
   disabled, expired or over-limit keys still contain license_key. If it doesn't, tell me:
   without these checks it accepts other apps' keys and refunded ones.
5. Verify the new host: POST ${apiBase}/v1/licenses/validate with
   license_key=00000000-0000-4000-8000-000000000000 must answer HTTP 404 with
   {"valid":false,"error":"license_key not found."}
6. Run the existing tests, then show me the diff and a short summary. If a key the tests
   use gets HTTP 404, don't change the tests: tell me which key. Lemon Squeezy test-mode
   keys arrive once I add my test-mode API key in the LemonKeys dashboard.

Reference: https://lemonkeys.io/docs/license-api.md`;
}

type Named = { product_id: number; product_name: string; variant_name: string };

// "1000000042 (FileFillet)", one entry per product ID: what a new app must find in meta.product_id.
export const productIds = (products: Named[]) =>
  [
    ...new Map(
      products.map((p) => [p.product_id, `${p.product_id} (${p.product_name}${p.variant_name === "Default" ? "" : ` · ${p.variant_name}`})`]),
    ).values(),
  ].join(", ");

// Apps that never used Lemon Squeezy: the assistant adds the three calls and the product check.
export function newAppPrompt(apiBase: string, products: Named[]) {
  return `Add license key checks to this app with the LemonKeys License API at ${apiBase}.
Requests are form-encoded POSTs with the header Accept: application/json. No API key is needed.

1. When the user enters a license key, POST ${apiBase}/v1/licenses/activate with
   license_key and instance_name (a name for this device). On "activated": true, store the
   key and instance.id. Otherwise show the "error" field.
2. On later launches, POST ${apiBase}/v1/licenses/validate with license_key and
   instance_id. "valid": true means licensed. Keep the last good answer for a few days, so
   the app keeps working without a network connection.
3. Accept a key only if meta.product_id is ${products.length > 1 ? "one of " : ""}${productIds(products)}.
   Keys of other apps validate too, so this check is required.
4. When the user removes the key or signs out, POST ${apiBase}/v1/licenses/deactivate with
   license_key and instance_id, then delete the stored values.
5. Verify the host: POST ${apiBase}/v1/licenses/validate with
   license_key=00000000-0000-4000-8000-000000000000 must answer HTTP 404 with
   {"valid":false,"error":"license_key not found."}
6. Add tests where the project has them, then show me the diff and a short summary.

Reference: https://lemonkeys.io/docs/license-api.md`;
}
