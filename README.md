# LemonKeys

Lemon Squeezy-compatible license keys, after Lemon Squeezy. Lemon Squeezy stops processing payments on
March 31, 2027 and its successor, Stripe Managed Payments, has no license keys. LemonKeys:

- **Imports in one click**: license keys, activations (original instance UUIDs), customers and product
  variants, pulled through the Lemon Squeezy API.
- **Speaks the Lemon Squeezy License API**: `POST /v1/licenses/activate|validate|deactivate`, same
  parameters, same JSON, same 404/422 bodies, same CORS. Apps change only the hostname.
- **Runs in parallel with Lemon Squeezy**: registers `license_key_created` / `license_key_updated`
  webhooks, and fetches activations made on Lemon Squeezy the first time a device checks in.
- **Issues new keys from Stripe, Paddle, Polar or Dodo Payments**: the seller connects their own account;
  paid checkouts get a key (same product/variant IDs), emailed to the buyer and shown on a claim page.
  Ended subscriptions expire keys, full refunds of one-time purchases disable them.
- **Hosted or self-hosted**: hosted plans (€9 / 1k valid keys, €29 / 10k, €99 / 50k, 14-day trial) are billed through
  Stripe Managed Payments; self-hosting is free under AGPL-3.0.

Documentation: [lemonkeys.io/docs](https://lemonkeys.io/docs) (source in `content/docs`, built with Fumadocs).

## Two modes, one codebase

| | Hosted service (lemonkeys.io) | Self-hosted |
| --- | --- | --- |
| Runs on | Vercel + Supabase (Postgres and Auth) | Docker or Heroku, with Postgres |
| Sign-in | Supabase Auth, any number of sellers | One owner with `OWNER_PASSWORD` |
| Billing | Stripe Managed Payments plans | None, no limits |
| Switched on by | `SUPABASE_URL`, `STRIPE_SECRET_KEY` | Leaving both empty |

## Deploy to Heroku

[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://www.heroku.com/deploy?template=https://github.com/LeanBytes/lemonkeys)

Uses `app.json` + `heroku.yml` (same Dockerfile): a Basic dyno (Eco dynos sleep, which delays license
checks) and Heroku Postgres Essential-0, about $12/month at Heroku's prices. Heroku asks for
`OWNER_PASSWORD` (your login) and generates `ENCRYPTION_KEY`. After the deploy, set `APP_URL` to the app's
https URL (Settings > Config Vars).

## Self-host with Docker

`docker-compose.yml` runs the published image (`ghcr.io/leanbytes/lemonkeys`, built by
`.github/workflows/docker-image.yml`) with Postgres 17. Nothing to build or clone:

```sh
mkdir lemonkeys && cd lemonkeys
curl -fsSLO https://raw.githubusercontent.com/LeanBytes/lemonkeys/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/LeanBytes/lemonkeys/main/.env.example -o .env
# fill in APP_URL, POSTGRES_PASSWORD, OWNER_PASSWORD, ENCRYPTION_KEY
docker compose up -d
```

Upgrade with `docker compose pull && docker compose up -d`; pin a version with `LEMONKEYS_IMAGE`.

## Develop

### Hosted mode (Supabase Auth)

```sh
npx supabase start          # local Supabase: Postgres :54322, API/Auth :54321, Studio :54323, Mailpit :54324
npx supabase status         # shows the publishable key
cat > .env.local <<'EOF'
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54322/postgres
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
EOF
npm install && npm run migrate && npm run dev
npm test                    # License API compatibility suite against the running app
```

Auth emails (sign-up confirmation, password reset) show up in Studio's Mailpit at http://localhost:54324.

### Self-hosted mode (owner password), in Docker

```sh
cp .env.example .env        # set OWNER_PASSWORD and ENCRYPTION_KEY (openssl rand -base64 32)
docker compose -f docker-compose.dev.yml up --build
DATABASE_URL=postgres://postgres:postgres@localhost:54339/postgres npm test
```

App on http://localhost:3000, key emails in Mailpit at http://localhost:8025.

### Hosted billing locally

```sh
STRIPE_SECRET_KEY=sk_test_… npm run stripe:setup     # creates the three plans (lookup keys lemonkeys_*)
docker compose -f docker-compose.dev.yml --profile stripe up   # forwards Stripe events to /api/webhooks/billing
```

Put `STRIPE_SECRET_KEY` and the `whsec_…` printed by the `stripe` container into `.env`, then restart the
app. Managed Payments must be activated in the Stripe Dashboard.

## Configuration

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public URL. With `https`, Lemon Squeezy and payment-provider webhooks are registered automatically. |
| `DATABASE_URL` | Postgres. Supabase: the transaction pooler string (port 6543) as copied; TLS is added and verified. |
| `ENCRYPTION_KEY` | Encrypts stored Lemon Squeezy and payment-provider API keys and signs the owner session. Never change it after setup. |
| `OWNER_PASSWORD` | Self-hosted only: the owner's login, at least 12 characters. Changing it signs out all sessions. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Hosted only: Supabase Auth. Unset = self-hosted mode. |
| `SMTP_URL`, `MAIL_FROM` | Key emails to buyers. Any SMTP provider, e.g. Resend: `smtps://resend:re_…@smtp.resend.com:465`. Sellers set sender name, reply-to, subject and text per account. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Hosted billing only. |

## Deploy the hosted service (Vercel + Supabase)

1. Supabase: create a project in Frankfurt. Copy the transaction pooler string into `DATABASE_URL`, the project URL and
   publishable key into `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY`. Under Authentication, set the Site URL
   to `https://lemonkeys.io`, add `https://lemonkeys.io/auth/callback` as a redirect URL, and configure
   custom SMTP (e.g. Resend) for auth emails. Under Authentication → Emails, make the links work in any browser,
   not only the one that asked for them: in **Confirm signup** link to
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`, in **Reset password** to
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`. All tables have
   row level security enabled, so the Data API exposes nothing; you can also turn the Data API off.
2. Vercel (Pro, imports run up to 800 s): import the repo, set the env vars above for Production only. Production
   builds run the migrations first; `vercel.json` pins the functions to Frankfurt, next to the database.
3. Domains: `lemonkeys.io` (primary, `www` redirects to it) and `api.lemonkeys.io` on the same project; the License
   API answers on both. Webhooks go to the apex, so it must not redirect.
4. Stripe: `npm run stripe:setup` against the live account, activate Managed Payments, allow plan
   switching in the customer portal, and add the `/api/webhooks/billing` endpoint
   (`checkout.session.completed`, `customer.subscription.*`).

## Code map

| Path | What |
| --- | --- |
| `lib/license-api.ts`, `app/v1/licenses/[action]/route.ts` | Lemon Squeezy-compatible License API |
| `lib/lemonsqueezy.ts`, `app/api/webhooks/lemonsqueezy/` | Import, re-sync, LS webhooks |
| `lib/sales.ts`, `lib/issuing.ts`, `app/api/webhooks/[provider]/`, `app/claim/` | Keys from the seller's Stripe, Paddle, Polar or Dodo Payments checkouts |
| `lib/billing.ts`, `app/api/webhooks/billing/` | LemonKeys plans, trial, grace period, moving up a plan |
| `app/dashboard/` | Seller dashboard (server actions, no client JS) |
| `app/(site)/` | SEO website, plus `sitemap.ts`, `robots.ts`, `llms.txt`, `pricing.md` |
| `db/migrations/` | SQL migrations, applied by `scripts/migrate.mjs` on start |

## Known gaps

- Error strings for disabled keys, expired keys and unknown instances are best guesses
  (`lib/license-api.ts`); the not-found and validation responses were probed against the live API.
  Confirm them with a disabled and an expired test key before launch.
- `?include=order-item` on license keys is undocumented by Lemon Squeezy; the import falls back to
  listing all order items if it's ignored.
- The import runs inside one request (fine for tens of thousands of keys); very large stores need a
  background job.
- No rate limiting on the License API yet; use the Vercel Firewall.

## License

[AGPL-3.0](LICENSE). Not affiliated with Lemon Squeezy, Stripe, Paddle, Polar or Dodo Payments.
