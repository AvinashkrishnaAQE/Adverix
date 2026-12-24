/**
 * Reads values out of a parsed JSON response with a small path language (no library):
 *
 *   reply                     a field
 *   choices.0.message.content a field inside a list item (also choices[0].message.content)
 *   items[-1].text            the last item of a list
 *   content[*].text           that field from every item (a reply joins them with new lines)
 *   ..text                    every "text" field at any depth
 *   $.data.reply              a leading $ or $. is ignored, so simple JSONPaths work as written
 *
 * An empty path means the whole value.
 */

type Segment =
  | { kind: 'key'; key: string }
  | { kind: 'index'; index: number }
  | { kind: 'all' }
  | { kind: 'deep'; key: string };

const TOKEN = /\.\.([^.[\]]+)|\.?([^.[\]]+)|\[\s*(-?\d+|\*|'[^']*'|"[^"]*")\s*\]/y;

/** Splits a path into segments, or returns null when it can't be read. */
export function parsePath(raw: string): Segment[] | null {
  let path = raw.trim();
  if (path === '$') return [];
  if (path.startsWith('$.') && !path.startsWith('$..')) path = path.slice(2);
  else if (path.startsWith('$')) path = path.slice(1);
  const out: Segment[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < path.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(path);
    if (!m || m.index !== at) return null;
    if (m[1] !== undefined) out.push({ kind: 'deep', key: m[1] });
    else if (m[2] !== undefined) {
      out.push(m[2] === '*' ? { kind: 'all' } : { kind: 'key', key: m[2] });
    } else {
      const b = m[3];
      if (b === '*') out.push({ kind: 'all' });
      else if (/^-?\d+$/.test(b)) out.push({ kind: 'index', index: Number(b) });
      else out.push({ kind: 'key', key: b.slice(1, -1) });
    }
  }
  return out;
}

/** An error message for a path that can't be read, or null when it is fine. */
export function pathProblem(path: string): string | null {
  return parsePath(path) === null
    ? `"${path}" is not a path Provvex can read. Use dots and [n], e.g. choices[0].message.content.`
    : null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function deepFind(node: unknown, key: string, out: unknown[], depth = 0): void {
  if (depth > 40) return;
  if (Array.isArray(node)) {
    for (const v of node) deepFind(v, key, out, depth + 1);
  } else if (isObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k === key) out.push(v);
      deepFind(v, key, out, depth + 1);
    }
  }
}

/** Every value the path points at, in document order. Empty when nothing matches. */
export function pickAll(root: unknown, path: string): unknown[] {
  const segs = parsePath(path);
  if (!segs) return [];
  let nodes: unknown[] = [root];
  for (const s of segs) {
    const next: unknown[] = [];
    for (const n of nodes) {
      if (s.kind === 'deep') deepFind(n, s.key, next);
      else if (s.kind === 'all') {
        if (Array.isArray(n)) next.push(...n);
        else if (isObject(n)) next.push(...Object.values(n));
      } else if (s.kind === 'index' || (s.kind === 'key' && /^-?\d+$/.test(s.key))) {
        const i = s.kind === 'index' ? s.index : Number(s.key);
        if (Array.isArray(n)) {
          const v = n[i < 0 ? n.length + i : i];
          if (v !== undefined) next.push(v);
        } else if (isObject(n) && s.kind === 'key' && s.key in n) next.push(n[s.key]);
      } else if (isObject(n) && Object.prototype.hasOwnProperty.call(n, s.key)) {
        next.push(n[s.key]);
      }
    }
    nodes = next;
    if (!nodes.length) break;
  }
  return nodes.filter((v) => v !== undefined);
}

/** The first value the path points at, or undefined. */
export function pickFirst(root: unknown, path: string): unknown {
  return pickAll(root, path)[0];
}

const asText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/**
 * The reply text at a path: one string as is, several values joined with new lines
 * (for [*] and ..). Null values are skipped. Undefined when nothing matches.
 */
export function pickText(root: unknown, path: string): string | undefined {
  const found = pickAll(root, path).filter((v) => v !== null);
  if (!found.length) return undefined;
  return found.map(asText).join('\n');
}

/** A single saved value (string, number or boolean) at a path, or undefined. */
export function pickScalar(root: unknown, path: string): string | undefined {
  const v = pickAll(root, path).find(
    (x) => typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean',
  );
  return v === undefined ? undefined : String(v);
}

/** For the connection test: paths to the longest text fields in a JSON body, best first. */
export function suggestTextPaths(root: unknown, limit = 3): string[] {
  const found: { path: string; len: number }[] = [];
  const walk = (node: unknown, path: string, depth: number) => {
    if (depth > 12 || found.length > 500) return;
    if (typeof node === 'string') {
      if (path && node.trim().length >= 2) found.push({ path, len: node.length });
    } else if (Array.isArray(node)) {
      node.forEach((v, i) => walk(v, `${path}[${i}]`, depth + 1));
    } else if (isObject(node)) {
      for (const [k, v] of Object.entries(node)) {
        const key = /^[A-Za-z_][A-Za-z0-9_-]*$/.test(k) ? k : `["${k}"]`;
        walk(v, path ? (key.startsWith('[') ? path + key : `${path}.${key}`) : key, depth + 1);
      }
    }
  };
  walk(root, '', 0);
  const ID_LIKE = /(^|\.)(id|uuid|.*_id|role|model|object|type|status|created(_at)?)$/i;
  return found
    .filter((f) => !ID_LIKE.test(f.path))
    .sort((a, b) => b.len - a.len)
    .slice(0, limit)
    .map((f) => f.path);
}
