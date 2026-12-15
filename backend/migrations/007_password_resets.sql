-- Forgot password: one-use reset links sent by email. Only a SHA-256 of the token is stored, so a
-- database leak can't be turned into working links.
CREATE TABLE password_resets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  ip          text
);
CREATE INDEX password_resets_user_idx ON password_resets (user_id, created_at DESC);
