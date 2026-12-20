-- Set when a seller edits a key's customer name or email on the key page: a sync keeps the edited values. False on every key
-- until then. With a default, so the version that is still running ignores the column.
alter table license_keys add column customer_edited boolean not null default false;
