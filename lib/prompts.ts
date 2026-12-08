// The prompt sellers hand to their coding assistant (Claude Code, Cursor, Codex…). It contains no secrets:
// the License API needs none, so the assistant only changes a hostname and checks the result.
export function appPrompt(apiBase: string) {
  return `Migrate this app's license checks from Lemon Squeezy to LemonKeys.

1. Find every call to https://api.lemonsqueezy.com/v1/licenses/ (activate, validate and
   deactivate), including base-URL constants, environment files, config and tests.
2. Replace only the host with ${apiBase}. Paths, parameters, headers and response
   handling stay exactly as they are: the API is identical.
3. Don't change other Lemon Squeezy API calls (checkout, webhooks, anything that uses an
   API key). List them for me instead.
4. Verify the new host: POST ${apiBase}/v1/licenses/validate with
   license_key=00000000-0000-4000-8000-000000000000 must answer HTTP 404 with
   {"valid":false,"error":"license_key not found."}
5. Run the existing tests, then show me the diff and a short summary.

Reference: https://lemonkeys.io/docs/license-api.md`;
}
