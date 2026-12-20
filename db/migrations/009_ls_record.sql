-- The Lemon Squeezy order a key came from, as Lemon Squeezy sent it: { key, order, order_item }. Null until a sync or import
-- has fetched it. Nullable and without a default, so the version that is still running ignores the column.
alter table license_keys add column ls_record jsonb;
