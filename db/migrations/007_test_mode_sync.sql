-- Encrypted test-mode Lemon Squeezy API key. A test-mode key only sees test data, so test keys sync with a key of their own,
-- next to the live one in ls_api_key.
alter table tenants add column ls_test_api_key text;
