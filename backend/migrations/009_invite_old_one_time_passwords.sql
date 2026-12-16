-- People added with the old one-time password who never signed in become "Invited", so an admin
-- can email them a proper invite. Their one-time password keeps working until they set their own.
UPDATE users SET invite_pending = true WHERE must_change_password AND last_login_at IS NULL;
