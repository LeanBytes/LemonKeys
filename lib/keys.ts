import { q } from "./db";

// The fields the key page saves. A name or email that differs from the stored one marks the key as edited, so a sync keeps
// it. The flag is read from the row before this update, so saving unchanged values leaves it alone.
export function updateKeyFields(
  tenantId: string,
  id: number,
  f: { disabled: boolean; activationLimit: number | null; customerName: string; customerEmail: string },
) {
  return q(
    `update license_keys set disabled = $3, activation_limit = $4, customer_name = $5, customer_email = $6,
       customer_edited = customer_edited or customer_name is distinct from $5 or customer_email is distinct from $6,
       updated_at = now()
     where tenant_id = $1 and id = $2`,
    [tenantId, id, f.disabled, f.activationLimit, f.customerName, f.customerEmail],
  );
}

// The keys search of the dashboard, within one seller's keys. An order number matches with or without the "#" the key page
// shows it with, so "#1007" and "1007" find the same key.
export function searchKeys(tenantId: string, search: string, product: string, offset: number, limit: number) {
  const like = search.replace(/[\\%_]/g, "\\$&");
  const orderNumber = search.replace(/^#/, "");
  return q(
    `select k.*, (select count(*) from instances i where i.license_key_id = k.id)::int as usage
     from license_keys k
     where k.tenant_id = $1 and ($2 = '' or k.key ilike $2 || '%' or k.customer_email ilike '%' || $2 || '%'
       or k.customer_name ilike '%' || $2 || '%' or k.ls_record #>> '{order,attributes,order_number}' = $5)
       and ($4 = '' or k.product_name = $4)
     order by k.created_at desc, k.id desc limit $6 offset $3`,
    [tenantId, like, offset, product, orderNumber, limit],
  );
}
