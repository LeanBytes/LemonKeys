-- Seller-written key emails, and delivery tracking so failed sends are retried.
alter table tenants add column email_subject text, add column email_body text;
alter table license_keys add column emailed_at timestamptz;
