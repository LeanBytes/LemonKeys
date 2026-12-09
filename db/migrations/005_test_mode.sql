-- Lemon Squeezy's test_mode flag, part of every License API answer. Imports and syncs copy it; Stripe keys take it from
-- the checkout (test-mode session ids start with cs_test_); manual keys are live.
alter table license_keys add column test_mode boolean not null default false;
update license_keys set test_mode = true where source = 'stripe' and starts_with(source_ref, 'cs_test_');
