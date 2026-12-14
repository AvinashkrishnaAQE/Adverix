-- Username and password for a connector's optional login step, encrypted (AES-256-GCM)
-- like the secret headers. Never returned by the API.
ALTER TABLE projects ADD COLUMN login_credentials_enc text;
