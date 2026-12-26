import { q } from "./db";

// The buyer's name and email from the key page's form. The form carries the values the page showed next to the ones the
// seller entered: a field the seller did not change is null here, so a sync that changed it after the page was opened is
// kept. A field counts as changed only when it differs after trimming, so adding a space is not an edit. A changed name or
// email is checked; an unchanged one is not.
export function buyerChange(fd: FormData): { customerName: string | null; customerEmail: string | null } {
  const field = (k: string) => String(fd.get(k) ?? "").trim();
  const edited = (k: string) => (field(k) === field(`original_${k}`) ? null : field(k));
  const customerName = edited("customer_name");
  if (customerName !== null && customerName.length > 200) throw new Error("The buyer's name is longer than 200 characters.");
  const customerEmail = edited("customer_email");
  if (customerEmail !== null) {
    // One address: no second "@" and no comma, so a list of recipients is not stored for the mailer to split.
    if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(customerEmail)) throw new Error("Enter the buyer's email address.");
    if (customerEmail.length > 200) throw new Error("The buyer's email address is longer than 200 characters.");
  }
  return { customerName, customerEmail };
}

// The labels from the key page: comma-separated, trimmed, each once. Null when the field is as the page showed it, so a key
// that hasn't got its store's label yet still gets it at the next sync.
export function labelsChange(fd: FormData): string[] | null {
  const field = (k: string) => String(fd.get(k) ?? "").trim();
  if (field("labels") === field("original_labels")) return null;
  const labels = [...new Set(field("labels").split(",").map((l) => l.trim()).filter(Boolean))];
  if (labels.length > 20 || labels.some((l) => l.length > 100)) {
    throw new Error("Use up to 20 labels of up to 100 characters each.");
  }
  return labels;
}

// The fields the key page saves. A name or email that was changed (not null) is written and marked as edited on its own, so
// a sync keeps that one and takes Lemon Squeezy's value for the other. Null leaves the stored value alone.
export function updateKeyFields(
  tenantId: string,
  id: number,
  f: {
    disabled: boolean;
    activationLimit: number | null;
    customerName: string | null;
    customerEmail: string | null;
    labels?: string[] | null;
  },
) {
  return q(
    `update license_keys set disabled = $3, activation_limit = $4,
       customer_name = coalesce($5::text, customer_name), customer_email = coalesce($6::text, customer_email),
       customer_name_edited = customer_name_edited or $5::text is not null,
       customer_email_edited = customer_email_edited or $6::text is not null,
       labels = coalesce($7::text[], labels), updated_at = now()
     where tenant_id = $1 and id = $2`,
    [tenantId, id, f.disabled, f.activationLimit, f.customerName, f.customerEmail, f.labels ?? null],
  );
}

// The keys search of the dashboard, within one seller's keys. An order number matches with or without the "#" the key page
// shows it with, so "#1007" and "1007" find the same key. A label, if given, must be one of the key's.
export function searchKeys(tenantId: string, search: string, product: string, offset: number, limit: number, label = "") {
  const like = search.replace(/[\\%_]/g, "\\$&");
  const orderNumber = search.replace(/^#/, "");
  return q(
    `select k.*, (select count(*) from instances i where i.license_key_id = k.id)::int as usage
     from license_keys k
     where k.tenant_id = $1 and ($2 = '' or k.key ilike $2 || '%' or k.customer_email ilike '%' || $2 || '%'
       or k.customer_name ilike '%' || $2 || '%' or k.ls_record #>> '{order,attributes,order_number}' = $5)
       and ($4 = '' or k.product_name = $4) and ($7 = '' or $7 = any(k.labels))
     order by k.created_at desc, k.id desc limit $6 offset $3`,
    [tenantId, like, offset, product, orderNumber, limit, label],
  );
}
