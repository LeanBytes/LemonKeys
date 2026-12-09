-- Lemon Squeezy's test_mode flag, part of every License API answer. Imports and syncs copy it; keys issued here are live.
alter table license_keys add column test_mode boolean not null default false;
