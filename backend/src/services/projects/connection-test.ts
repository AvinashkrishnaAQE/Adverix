import {
  ChatSession,
  templateProblems,
  type ConnectorConfig,
  type TargetSecrets,
} from '../connector/rest-connector.js';

/** Runs the connector once (login, setup and one harmless message) and reports each step. */
export async function testConnection(c: ConnectorConfig, secrets: TargetSecrets, prompt: string) {
  const problems = templateProblems(c);
  const r = await new ChatSession(c, secrets, { preview: true }).send(prompt);
  return {
    ok: r.ok && !problems.length,
    status: r.status,
    latencyMs: r.latencyMs,
    reply: r.reply.slice(0, 2000),
    rawPreview: r.rawPreview,
    error: r.error ?? null,
    problems,
    steps: r.steps,
  };
}
