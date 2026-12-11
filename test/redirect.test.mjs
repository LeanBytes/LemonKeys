// The redirect after a sign-in link. Runs without the app: node --test test/redirect.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { sameSite } from "../lib/redirect.ts";

const origin = "https://lemonkeys.io";

test("keeps paths on this site", () => {
  assert.equal(sameSite("/reset-password", origin).href, "https://lemonkeys.io/reset-password");
  assert.equal(sameSite("/dashboard?start=fresh", origin).href, "https://lemonkeys.io/dashboard?start=fresh");
  assert.equal(sameSite("", origin).href, "https://lemonkeys.io/dashboard");
});

test("sends links to other sites to the dashboard", () => {
  for (const next of ["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com/", "javascript:alert(1)", "http://[", "https://lemonkeys.io.evil.com"]) {
    assert.equal(sameSite(next, origin).href, "https://lemonkeys.io/dashboard", next);
  }
});
