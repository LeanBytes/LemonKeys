-- First License API request for one of the tenant's keys: the dashboard checklist's "app updated" signal.
alter table tenants add column api_seen_at timestamptz;
