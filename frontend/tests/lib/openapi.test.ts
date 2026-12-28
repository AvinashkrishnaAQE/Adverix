import { describe, expect, it } from 'vitest';

import { parseSpec, suggestPicks } from '@/lib/openapi';

const SPEC = {
  openapi: '3.0.3',
  info: { title: 'ShopBot API', version: '1.2' },
  servers: [{ url: 'https://bot.example.com/api/' }],
  paths: {
    '/auth/login': {
      post: {
        summary: 'Log in',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { email: { type: 'string' }, password: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: { type: 'object', properties: { access_token: { type: 'string' } } },
              },
            },
          },
        },
      },
    },
    '/chat': {
      post: {
        summary: 'Send a message',
        security: [{ bearer: [] }],
        requestBody: {
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ChatRequest' },
            },
          },
        },
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: { type: 'object', properties: { reply: { type: 'string' } } },
              },
            },
          },
        },
      },
    },
    '/health': { get: { responses: { '200': { description: 'ok' } } } },
  },
  components: {
    schemas: {
      ChatRequest: { type: 'object', properties: { message: { type: 'string' } } },
    },
  },
};

describe('parseSpec', () => {
  it('reads operations, the server and $refs', () => {
    const spec = parseSpec(JSON.stringify(SPEC));
    expect(spec.title).toBe('ShopBot API');
    expect(spec.version).toBe('1.2');
    expect(spec.server).toBe('https://bot.example.com/api');
    expect(spec.operations.map((o) => o.id)).toEqual([
      'POST /auth/login',
      'POST /chat',
      'GET /health',
    ]);
    const chat = spec.operations.find((o) => o.id === 'POST /chat')!;
    expect(chat.secured).toBe(true);
    expect(chat.requestSchema).toMatchObject({ properties: { message: { type: 'string' } } });
  });

  it('reads YAML too', () => {
    const yaml = `openapi: 3.1.0
info:
  title: Tiny
paths:
  /ask:
    post:
      responses:
        '200':
          description: ok
`;
    expect(parseSpec(yaml).operations[0].id).toBe('POST /ask');
  });

  it('gives clear errors', () => {
    expect(() => parseSpec('   ')).toThrow('empty');
    expect(() => parseSpec('{bad json')).toThrow('Not valid JSON or YAML');
    expect(() => parseSpec('{"swagger":"2.0","paths":{}}')).toThrow('Swagger 2.0');
    expect(() => parseSpec('{"openapi":"3.0.0"}')).toThrow('no paths');
    expect(() => parseSpec('{"openapi":"3.0.0","paths":{}}')).toThrow('no operations');
    expect(() => parseSpec('{"info":{}}')).toThrow('Not an OpenAPI 3.x document');
  });
});

describe('suggestPicks', () => {
  it('finds the login and chat endpoints', () => {
    const picks = suggestPicks(parseSpec(JSON.stringify(SPEC)));
    expect(picks.login).toBe('POST /auth/login');
    expect(picks.chat).toBe('POST /chat');
    expect(picks.setup).toBe('');
  });
});
