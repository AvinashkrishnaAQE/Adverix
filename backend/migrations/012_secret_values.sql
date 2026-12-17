-- Named secret values a connector uses anywhere as {{secret.NAME}} (API keys, OAuth client
-- secrets…), encrypted (AES-256-GCM) like the secret headers. Never returned by the API.
ALTER TABLE projects ADD COLUMN secret_values_enc text;
