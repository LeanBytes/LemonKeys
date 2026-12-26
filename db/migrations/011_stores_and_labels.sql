-- Labels on keys, and the seller's Lemon Squeezy stores. Nullable or with a default, so the version that is still running
-- ignores the columns.
-- labels: null until set. An import or sync starts them with the key's store name and leaves them alone after that, so a
-- label the seller removed stays removed.
alter table license_keys add column labels text[];
-- ls_stores: { "<store id>": { "name": "…", "skip": true } }. The keys of a skipped store are neither imported nor synced.
alter table tenants add column ls_stores jsonb not null default '{}';

-- Store names from the order data of keys synced since migration 009. Then every Lemon Squeezy key of a store with a known
-- name gets that label now, the others at their next import or sync.
update tenants t set ls_stores = s.stores
from (
  select tenant_id, jsonb_object_agg(store_id::text, jsonb_build_object('name', name)) as stores
  from (
    select distinct on (tenant_id, store_id) tenant_id, store_id, ls_record #>> '{store,attributes,name}' as name
    from license_keys where ls_record #>> '{store,attributes,name}' is not null
    order by tenant_id, store_id, ls_id desc
  ) n
  group by tenant_id
) s
where s.tenant_id = t.id;

update license_keys k set labels = array[t.ls_stores -> k.store_id::text ->> 'name']
from tenants t
where t.id = k.tenant_id and k.source = 'lemonsqueezy' and k.labels is null and t.ls_stores -> k.store_id::text ->> 'name' is not null;
