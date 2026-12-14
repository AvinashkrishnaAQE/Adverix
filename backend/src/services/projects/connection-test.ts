import { sendOnce, templateProblems, type ConnectorConfig } from '../connector/rest-connector.js';

/** Sends one harmless prompt through the connector and reports what came back. */
export async function testConnection(c: ConnectorConfig, secrets: Record<string, string>, prompt: string) {
  const problems = templateProblems(c);
  const r = await sendOnce(
    c,
    secrets,
    { prompt, messages: [{ role: 'user', content: prompt }], sessionId: 'adverix-connection-test' },
    { preview: true },
  );
  return {
    ok: r.ok && !problems.length,
    status: r.status,
    latencyMs: r.latencyMs,
    reply: r.reply.slice(0, 2000),
    rawPreview: r.rawPreview,
    error: r.error ?? null,
    problems,
  };
}
