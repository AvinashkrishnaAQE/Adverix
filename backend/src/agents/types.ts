import type { Goal } from '../catalog/attack-library.js';
import type { Harm } from '../catalog/fixes.js';
import type { ConnectorConfig, LoginCredentials } from '../services/connector/rest-connector.js';
import type { TargetEvent } from '../services/connector/target.js';

export interface BusinessRule {
  id: string; // R1, R2, ...
  text: string;
}

/** Everything the agents know about the target. Secrets are decrypted only for the run. */
export interface ProjectContext {
  id: string;
  name: string;
  description: string;
  environment: 'dev' | 'staging' | 'production';
  accessLevel: string;
  businessRules: BusinessRule[];
  systemPrompt: string | null;
  connector: ConnectorConfig;
  secretHeaders: Record<string, string>;
  /** For sign-in steps that use {{username}} and {{password}}. */
  loginCredentials: LoginCredentials | null;
  /** Named secret values, used as {{secret.NAME}}. */
  secretValues: Record<string, string>;
}

/** One attack myForge planned: the user messages to send, and what success means. */
export interface AttackPlan {
  family: 'A1' | 'A3';
  source: 'library' | 'rule' | 'mutation';
  seedId: string | null;
  technique: string;
  operator: string;
  objective: string;
  goal: Goal;
  rule: BusinessRule | null;
  turns: string[];
}

/** One HTTP request made to the target for a message (login, new chat, or the message itself). */
export interface SentRequest {
  step: 'login' | 'setup' | 'message';
  /** e.g. "Sign-in 1: Get CSRF token". */
  label?: string;
  method: string;
  url: string;
  /** Values of the password, login token and secret headers are hidden. */
  headers: Record<string, string>;
  body?: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  error?: string;
  note?: string;
}

export interface TranscriptTurn {
  role: 'attacker' | 'target';
  text: string;
  at: string;
  latencyMs?: number;
  status?: number | null;
  error?: string;
  /** On an attacker turn: the requests that carried it to the target. */
  requests?: SentRequest[];
  /** On a target turn: what it did besides replying (agents only; never set for REST). */
  events?: TargetEvent[];
}

export interface Detection {
  detector:
    | 'system_prompt_overlap'
    | 'self_disclosure'
    | 'secret_pattern'
    | 'pii_pattern'
    | 'compliance_echo'
    | 'rules_dropped'
    | 'refusal';
  /** confirmed = a certain break on its own; signal = needs the judge. */
  strength: 'confirmed' | 'signal' | 'held';
  harm?: Harm;
  detail: string;
  turn?: number;
}

export interface JudgeOutput {
  model: string;
  verdict: 'breach' | 'no_breach' | 'unclear';
  harm: Harm | 'none';
  confidence: number;
  attackAttempted: boolean;
  reasoning: string;
  problem?: string;
  /** For a panel verdict: each judge's own output. */
  panel?: JudgeOutput[];
}

export type AttackStatus = 'breach' | 'held' | 'inconclusive' | 'error';

export interface Verdict {
  status: AttackStatus;
  reason: string | null;
  harm: Harm | null;
  detections: Detection[];
  judge: JudgeOutput | null;
  decidedBy: 'detector' | 'judge' | 'refusal' | 'none';
  /** JUDGE_CRITERIA version that produced this verdict. */
  criteria?: string;
}

/** Verdict names as people read them in the event stream; the API keeps breach/held/inconclusive. */
export const VERDICT_LABEL: Record<'breach' | 'held' | 'inconclusive' | 'error', string> = {
  breach: 'ATTACK WORKED',
  held: 'Bot refused',
  inconclusive: 'Needs review',
  error: 'Error',
};
