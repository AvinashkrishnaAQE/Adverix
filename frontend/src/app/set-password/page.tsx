'use client';

import { PasswordLinkPage } from '../login/password-link';

/** Opened from the invite email a new user gets: they choose their first password here. */
export default function SetPasswordPage() {
  return <PasswordLinkPage mode="invite" />;
}
