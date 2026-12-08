-- One tenant per seller: a Supabase Auth user id when hosted, "owner" when self-hosted.
create table tenants (
  id text primary key,
  store_name text,
  support_email text,
  plan text not null default 'none',          -- starter | growth | scale (hosted billing only)
  plan_status text,                           -- Stripe subscription status
  stripe_customer_id text unique,
  stripe_subscription_id text,
  grace_ends_at timestamptz,                  -- License API rejects this tenant's keys after this
  ls_api_key text,                            -- encrypted Lemon Squeezy API key
  ls_webhook_secret text not null default replace(gen_random_uuid()::text, '-', ''),
  ls_synced_at timestamptz,
  stripe_api_key text,                        -- encrypted key of the seller's own Stripe account
  stripe_webhook_secret text,                 -- encrypted
  created_at timestamptz not null default now()
);

-- What a new key is issued as. Imported Lemon Squeezy variants keep their IDs.
create table products (
  id bigserial primary key,
  tenant_id text not null references tenants (id) on delete cascade,
  store_id bigint not null default 0,
  product_id bigint not null,
  product_name text not null,
  variant_id bigint not null,
  variant_name text not null default 'Default',
  activation_limit int,                       -- null = unlimited
  expires_after_days int,                     -- null = perpetual, or until the subscription ends
  stripe_ref text,                            -- Stripe price_… or prod_… that issues this product
  unique (tenant_id, product_id, variant_id),
  unique (tenant_id, stripe_ref)
);

create table license_keys (
  id bigserial primary key,
  tenant_id text not null references tenants (id) on delete cascade,
  key text not null,
  source text not null,                       -- lemonsqueezy | stripe | manual
  source_ref text unique,                     -- idempotency for issued keys
  ls_id bigint,                               -- Lemon Squeezy license key id, returned as license_key.id
  status text not null default 'inactive',    -- last upstream status; only 'expired' is sticky
  disabled boolean not null default false,
  activation_limit int,                       -- null = unlimited
  expires_at timestamptz,
  store_id bigint not null default 0,
  order_id bigint not null default 0,
  order_item_id bigint not null default 0,
  product_id bigint not null default 0,
  product_name text not null default '',
  variant_id bigint not null default 0,
  variant_name text not null default '',
  customer_id bigint not null default 0,
  customer_name text not null default '',
  customer_email text not null default '',
  stripe_subscription_id text,
  stripe_payment_intent_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, ls_id)
);
create unique index license_keys_key_idx on license_keys (lower(key));
create index license_keys_tenant_idx on license_keys (tenant_id, created_at desc);
create index license_keys_subscription_idx on license_keys (stripe_subscription_id) where stripe_subscription_id is not null;
create index license_keys_payment_intent_idx on license_keys (stripe_payment_intent_id) where stripe_payment_intent_id is not null;

-- Activations. The id is the instance_id clients store, kept from Lemon Squeezy on import.
create table instances (
  id uuid primary key default gen_random_uuid(),
  license_key_id bigint not null references license_keys (id) on delete cascade,
  name text not null,
  source text not null default 'lemonkeys',   -- lemonsqueezy | lemonkeys
  created_at timestamptz not null default now()
);
create index instances_key_idx on instances (license_key_id);

-- Supabase exposes the public schema over its Data API. RLS without policies closes that door;
-- the app connects as the table owner and is unaffected.
alter table tenants enable row level security;
alter table products enable row level security;
alter table license_keys enable row level security;
alter table instances enable row level security;
