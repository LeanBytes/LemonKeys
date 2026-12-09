// Two JSON answers, flattened to dotted fields ("license_key.status"): the fields whose values differ.
// No imports, so the test can load it with plain Node.
const flat = (o: unknown, pre = ""): Record<string, unknown> =>
  o !== null && typeof o === "object" && !Array.isArray(o)
    ? Object.assign({}, ...Object.entries(o).map(([k, v]) => flat(v, pre ? `${pre}.${k}` : k)))
    : { [pre]: o };

export function diffAnswers(a: object, b: object) {
  const fa = flat(a);
  const fb = flat(b);
  return [...new Set([...Object.keys(fa), ...Object.keys(fb)])]
    .filter((k) => JSON.stringify(fa[k]) !== JSON.stringify(fb[k]))
    .map((field) => ({ field, a: fa[field], b: fb[field] }));
}
