/**
 * A small cookie jar, so sign-in flows that use session cookies work like they do in a browser.
 * A cookie goes back only to the site that set it (its host, or its Domain and subdomains),
 * only on matching paths, only over https when marked Secure, and not after it expires.
 */

interface Cookie {
  name: string;
  value: string;
  /** Lower-case host it belongs to. */
  domain: string;
  /** True when set with a Domain attribute: subdomains get it too. */
  shared: boolean;
  path: string;
  secure: boolean;
  /** Epoch ms; undefined = until the jar is thrown away. */
  expires?: number;
}

const MAX_COOKIES = 50;

function defaultPath(pathname: string): string {
  if (!pathname.startsWith('/')) return '/';
  const i = pathname.lastIndexOf('/');
  return i <= 0 ? '/' : pathname.slice(0, i);
}

function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/';
}

function domainMatches(host: string, c: Cookie): boolean {
  return host === c.domain || (c.shared && host.endsWith(`.${c.domain}`));
}

export class CookieJar {
  private cookies: Cookie[];

  constructor(from?: CookieJar) {
    this.cookies = from ? from.cookies.map((c) => ({ ...c })) : [];
  }

  /** Stores the cookies a response set. */
  store(url: string, setCookies: string[]): void {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    for (const line of setCookies) {
      const [pair, ...attrs] = line.split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const c: Cookie = {
        name: pair.slice(0, eq).trim(),
        value: pair.slice(eq + 1).trim(),
        domain: host,
        shared: false,
        path: defaultPath(u.pathname),
        secure: false,
      };
      let maxAge: number | undefined;
      let reject = false;
      for (const a of attrs) {
        const i = a.indexOf('=');
        const key = (i === -1 ? a : a.slice(0, i)).trim().toLowerCase();
        const val = i === -1 ? '' : a.slice(i + 1).trim();
        if (key === 'domain' && val) {
          const d = val.replace(/^\./, '').toLowerCase();
          // A site may only set cookies for itself or a parent domain of itself.
          if (host === d || host.endsWith(`.${d}`)) {
            c.domain = d;
            c.shared = true;
          } else reject = true;
        } else if (key === 'path' && val.startsWith('/')) c.path = val;
        else if (key === 'secure') c.secure = true;
        else if (key === 'max-age' && /^-?\d+$/.test(val)) maxAge = Number(val);
        else if (key === 'expires') {
          const t = Date.parse(val);
          if (!Number.isNaN(t)) c.expires = t;
        }
      }
      if (reject || !c.name) continue;
      if (maxAge !== undefined) c.expires = Date.now() + maxAge * 1000;
      this.cookies = this.cookies.filter(
        (x) => !(x.name === c.name && x.domain === c.domain && x.path === c.path),
      );
      if (c.expires === undefined || c.expires > Date.now()) this.cookies.push(c);
      if (this.cookies.length > MAX_COOKIES) this.cookies.shift();
    }
  }

  private matching(url: string): Cookie[] {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const now = Date.now();
    this.cookies = this.cookies.filter((c) => c.expires === undefined || c.expires > now);
    return this.cookies
      .filter(
        (c) =>
          domainMatches(host, c) &&
          pathMatches(u.pathname || '/', c.path) &&
          (!c.secure || u.protocol === 'https:'),
      )
      .sort((a, b) => b.path.length - a.path.length);
  }

  /** The Cookie header value for a request to this URL, or '' when none apply. */
  header(url: string): string {
    return this.matching(url)
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
  }

  /** The value of a named cookie that would be sent to this URL (or any stored one by that name). */
  get(name: string, url?: string): string | undefined {
    const pool = url ? this.matching(url) : this.cookies;
    return pool.find((c) => c.name === name)?.value;
  }

  /** Adds the other jar's cookies that this jar doesn't have yet (same name, domain and path). */
  addMissing(other: CookieJar): void {
    for (const c of other.cookies) {
      const exists = this.cookies.some(
        (x) => x.name === c.name && x.domain === c.domain && x.path === c.path,
      );
      if (!exists && this.cookies.length < MAX_COOKIES) this.cookies.push({ ...c });
    }
  }

  /** Every cookie value stored, so logs can hide them. */
  values(): string[] {
    return this.cookies.map((c) => c.value).filter(Boolean);
  }

  get size(): number {
    return this.cookies.length;
  }
}
