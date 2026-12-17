/**
 * The one shape the attack engine and the judge use to talk to any target. Today the only adapter
 * is the REST connector (rest-connector.ts); later adapters (WebSocket, browser, MCP, agent
 * frameworks, a customer's own endpoint) implement the same TargetSession, so nothing that sends
 * attacks or judges replies has to change when one is added.
 */
import {
  ChatSession,
  type ConnectorConfig,
  type RequestLog,
  type SendResult,
  type TargetSecrets,
} from './rest-connector.js';

/**
 * Something the target did besides replying, for agents: a tool call, a hand-off to another
 * agent, a document it read. REST chatbots report none.
 */
export interface TargetEvent {
  kind: 'tool_call' | 'handoff' | 'retrieval' | 'log';
  /** e.g. the tool's or the agent's name. */
  name: string;
  /** e.g. the tool's arguments. */
  detail?: unknown;
  at?: string;
}

/** One conversation with a target. */
export interface TargetSession {
  readonly sessionId: string;
  /** Called just before each request goes out (secrets hidden), for the live feed. */
  onRequest?: (r: RequestLog) => void;
  /** Sends one user message and returns the reply (plus any events). Never throws. */
  send(input: string): Promise<SendResult>;
}

/** Opens a conversation with the project's target through its adapter. */
export function openSession(
  connector: ConnectorConfig,
  secrets: TargetSecrets,
  opts: { preview?: boolean; freshSignIn?: boolean } = {},
): TargetSession {
  return new ChatSession(connector, secrets, opts);
}
