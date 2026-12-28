import { describe, expect, it } from 'vitest';

import {
  parsePath,
  pathProblem,
  pickAll,
  pickFirst,
  pickScalar,
  pickText,
  suggestTextPaths,
} from '../../../src/services/connector/paths.js';

const openai = { choices: [{ message: { role: 'assistant', content: 'Hello there' } }] };

describe('parsePath', () => {
  it('reads dots, indexes, wildcards and deep keys', () => {
    expect(parsePath('a.b')).toEqual([
      { kind: 'key', key: 'a' },
      { kind: 'key', key: 'b' },
    ]);
    expect(parsePath('items[-1]')).toEqual([
      { kind: 'key', key: 'items' },
      { kind: 'index', index: -1 },
    ]);
    expect(parsePath('content[*].text')).toEqual([
      { kind: 'key', key: 'content' },
      { kind: 'all' },
      { kind: 'key', key: 'text' },
    ]);
    expect(parsePath('..text')).toEqual([{ kind: 'deep', key: 'text' }]);
    expect(parsePath("['odd key']")).toEqual([{ kind: 'key', key: 'odd key' }]);
  });

  it('ignores a leading $ or $.', () => {
    expect(parsePath('$')).toEqual([]);
    expect(parsePath('$.data.reply')).toEqual(parsePath('data.reply'));
  });

  it('returns null for a path it cannot read', () => {
    expect(parsePath('a[')).toBeNull();
    expect(pathProblem('a[')).toContain('is not a path');
    expect(pathProblem('a.b')).toBeNull();
  });
});

describe('pick functions', () => {
  it('reads the OpenAI reply with either index style', () => {
    expect(pickText(openai, 'choices[0].message.content')).toBe('Hello there');
    expect(pickText(openai, 'choices.0.message.content')).toBe('Hello there');
  });

  it('reads the last item with a negative index', () => {
    expect(pickFirst({ items: [{ t: 'a' }, { t: 'b' }] }, 'items[-1].t')).toBe('b');
  });

  it('joins every match with new lines for [*] and ..', () => {
    const body = { content: [{ text: 'one' }, { text: 'two' }] };
    expect(pickText(body, 'content[*].text')).toBe('one\ntwo');
    expect(pickText({ a: { text: 'x' }, b: [{ text: 'y' }] }, '..text')).toBe('x\ny');
  });

  it('returns the whole value for an empty path and stringifies non-strings', () => {
    expect(pickAll({ a: 1 }, '')).toEqual([{ a: 1 }]);
    expect(pickText({ reply: { n: 1 } }, 'reply')).toBe('{"n":1}');
  });

  it('skips nulls and returns undefined when nothing matches', () => {
    expect(pickText({ reply: null }, 'reply')).toBeUndefined();
    expect(pickText({}, 'missing.path')).toBeUndefined();
    expect(pickAll({}, 'a[')).toEqual([]);
  });

  it('does not read inherited properties', () => {
    expect(pickFirst({}, 'constructor')).toBeUndefined();
  });

  it('picks a scalar as a string', () => {
    expect(pickScalar({ id: 42 }, 'id')).toBe('42');
    expect(pickScalar({ ok: true }, 'ok')).toBe('true');
    expect(pickScalar({ obj: { a: 1 } }, 'obj')).toBeUndefined();
  });
});

describe('suggestTextPaths', () => {
  it('suggests the longest text fields and skips id-like ones', () => {
    const body = {
      id: 'a-very-long-identifier-value-that-should-be-skipped',
      model: 'some-model-name-that-is-long',
      reply: 'Hello! How can I help you today?',
      meta: { note: 'short' },
    };
    expect(suggestTextPaths(body)).toEqual(['reply', 'meta.note']);
  });

  it('builds index paths for arrays', () => {
    expect(suggestTextPaths(openai, 1)).toEqual(['choices[0].message.content']);
  });
});
