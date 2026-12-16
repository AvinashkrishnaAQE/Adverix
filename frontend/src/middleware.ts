import { NextResponse, type NextRequest } from 'next/server';

/**
 * Cheap gate only: is there a session cookie at all? The API verifies the JWT on every call
 * and a 401 there sends the user back to /login (src/lib/api.ts).
 */
const PUBLIC = ['/login', '/forgot-password', '/reset-password', '/set-password'];
// Signed-in visitors are sent on to Home from these; reset and invite links still open while signed in.
const SIGNED_OUT_ONLY = ['/login', '/forgot-password'];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = Boolean(req.cookies.get('ax_token')?.value);
  // The landing page is open to everyone, signed in or not.
  if (pathname === '/') return NextResponse.next();
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!hasSession && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  if (hasSession && SIGNED_OUT_ONLY.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = '/home';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the API proxy, Next internals and static files.
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.(?:svg|png|ico|txt)$).*)'],
};
