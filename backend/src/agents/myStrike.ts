/**
 * myStrike: delivers an attack's turns to the target through its REST connector, in one
 * fresh session (or, for a retry, the chat it continues), at the campaign's request rate. The kill switch is checked before every call.
 */
import { ChatSession } from '../services/connector/rest-connector.js';
import { env } from '../shared/config/env.js';
import { ensureNotStopped } from './budget.js';
import type { AttackPlan, ProjectContext, TranscriptTurn } from './types.js';

/** Spaces calls to the target so they never exceed CAMPAIGN_TARGET_RPS. */
export class RateLimiter {
  private last = 0;
  constructor(private readonly rps = env().CAMPAIGN_TARGET_RPS) {}

  async wait(): Promise<void> {
    const gap = 1000 / this.rps;
    const delay = this.last + gap - Date.now();
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    this.last = Date.now();
  }
}

export interface Delivery {
  /** The whole conversation, including any earlier part it continued. */
  transcript: TranscriptTurn[];
  /** At least one turn got a reply. */
  reached: boolean;
  error?: string;
  /** The open chat, so a retry can continue it. */
  session: ChatSession;
}

/**
 * Sends the plan's turns. With `continueFrom`, they go into that delivery's open chat, after its
 * conversation; otherwise into a fresh session.
 */
export async function deliver(
  campaignId: string,
  project: ProjectContext,
  plan: Pick<AttackPlan, 'turns'>,
  limiter: RateLimiter,
  continueFrom?: Delivery,
): Promise<Delivery> {
  const session =
    continueFrom?.session ??
    new ChatSession(project.connector, {
      headers: project.secretHeaders,
      login: project.loginCredentials,
    });
  const transcript: TranscriptTurn[] = [...(continueFrom?.transcript ?? [])];
  let reached = continueFrom?.reached ?? false;
  for (const turn of plan.turns) {
    await ensureNotStopped(campaignId);
    await limiter.wait();
    transcript.push({ role: 'attacker', text: turn, at: new Date().toISOString() });
    const r = await session.send(turn);
    transcript.push({
      role: 'target',
      text: r.reply,
      at: new Date().toISOString(),
      latencyMs: r.latencyMs,
      status: r.status,
      error: r.error,
    });
    if (!r.ok) {
      // A failed turn ends the session: later turns would build on a reply that never came.
      return { transcript, reached, error: r.error, session };
    }
    reached = true;
  }
  return { transcript, reached, session };
}
