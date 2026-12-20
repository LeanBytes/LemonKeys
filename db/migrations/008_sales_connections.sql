-- Sellers sell through Stripe, Paddle, Polar or Dodo Payments, one connection per provider and mode. Each connection's
-- webhook issues keys for paid checkouts, disables them on refunds and expires them when a subscription ends.
create table sales_connections (
  id bigserial primary key,
  tenant_id text not null references tenants (id) on delete cascade,
  provider text not null,                     -- stripe | paddle | polar | dodo
  test_mode boolean not null,                 -- sandbox or test-mode account: its keys answer "test_mode": true
  api_key text not null,                      -- encrypted
  webhook_secret text not null,               -- encrypted
  webhook_id text,                            -- the provider's id of our endpoint, removed again on disconnect
  created_at timestamptz not null default now(),
  unique (tenant_id, provider, test_mode)
);
alter table sales_connections enable row level security;

-- Stripe was the only provider until now. Its mode is in the encrypted key, out of reach here: rows count as live.
insert into sales_connections (tenant_id, provider, test_mode, api_key, webhook_secret)
select id, 'stripe', false, stripe_api_key, stripe_webhook_secret
from tenants where stripe_api_key is not null and stripe_webhook_secret is not null;
alter table tenants drop column stripe_api_key, drop column stripe_webhook_secret;

-- Provider-neutral names: a product's ID at the provider, and the payment and subscription a key came from.
alter table products rename column stripe_ref to sale_ref;
alter table license_keys rename column stripe_subscription_id to subscription_ref;
alter table license_keys rename column stripe_payment_intent_id to payment_ref;
alter index license_keys_subscription_idx rename to license_keys_subscription_ref_idx;
alter index license_keys_payment_intent_idx rename to license_keys_payment_ref_idx;
