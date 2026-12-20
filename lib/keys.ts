import { q } from "./db";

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
