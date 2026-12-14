import { cookies } from 'next/headers';

import { Landing } from '@/components/landing/landing';

/** Public landing page. Signed-in visitors get "Open console" instead of "Sign in". */
export default function HomePage() {
  const signedIn = Boolean(cookies().get('ax_token')?.value);
  return <Landing signedIn={signedIn} />;
}
