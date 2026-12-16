-- Invites: a new user gets an emailed "set your password" link instead of a one-time password.
-- Invite links live in password_resets next to reset links; purpose tells them apart.
ALTER TABLE password_resets
  ADD COLUMN purpose text NOT NULL DEFAULT 'reset' CHECK (purpose IN ('reset', 'invite'));

-- True from the moment someone is invited until they set their own password.
ALTER TABLE users ADD COLUMN invite_pending boolean NOT NULL DEFAULT false;
