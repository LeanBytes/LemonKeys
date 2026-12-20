-- Set when a seller edits a key's customer name (or email) on the key page: a sync keeps the edited value, and the other one
-- still follows Lemon Squeezy. False on every key until then. With a default, so the version that is still running ignores
-- the columns.
alter table license_keys
  add column customer_name_edited boolean not null default false,
  add column customer_email_edited boolean not null default false;
