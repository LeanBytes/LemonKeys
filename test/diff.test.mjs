// The comparison behind the dashboard's "Check a key" step. Runs without the app: node --test test/diff.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { diffAnswers } from "../lib/diff.ts";

const answer = () => ({
  "HTTP status": 200,
  valid: true,
  error: null,
  license_key: { status: "active", activation_limit: 3, activation_usage: 1, expires_at: null },
  instance: null,
  meta: { product_id: 4, customer_email: "jane@example.com" },
});

test("identical answers have no differences", () => {
  assert.deepEqual(diffAnswers(answer(), answer()), []);
});

test("lists each differing field once, including fields only one side has", () => {
  const ours = answer();
  ours.license_key.activation_usage = 2;
  delete ours.meta.customer_email;
  ours.meta.extra = "x";
  assert.deepEqual(diffAnswers(answer(), ours), [
    { field: "license_key.activation_usage", a: 1, b: 2 },
    { field: "meta.customer_email", a: "jane@example.com", b: undefined },
    { field: "meta.extra", a: undefined, b: "x" },
  ]);
});

test("a missing key compares field by field against a full answer", () => {
  const notFound = { "HTTP status": 404, valid: false, error: "license_key not found." };
  const fields = diffAnswers(notFound, answer()).map((d) => d.field);
  assert.deepEqual(fields.slice(0, 3), ["HTTP status", "valid", "error"]);
  assert.ok(fields.includes("license_key.status") && fields.includes("instance"));
});
