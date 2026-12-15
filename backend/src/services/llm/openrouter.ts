/**
 * OpenRouter client (OpenAI-compatible chat completions) for myForge and myJudge.
 * Structured JSON output via response_format json_schema; falls back to extracting the first
 * JSON object from the text for models that ignore it. Cost comes from OpenRouter's usage
 * accounting (usage.include = true), so campaign budgets are in real USD.
 *
 * Only the API key from .env is used; it is never logged or returned.
 */
import { env } from '../../shared/config/env.js';

export type LlmRole = 'forge' | 'judge';

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface LlmResult<T> {
  model: string;
  data: T | null;
  usage: LlmUsage;
  /** Set when the model refused or returned nothing usable. Safe to show. */
  problem?: string;
}

export class LlmUnavailable extends Error {}

/**
 * The judge panel: OPENROUTER_JUDGE_MODEL is one model id or a comma-separated list, e.g.
 * "openai/gpt-6-luna,anthropic/claude-haiku-5.5,openai/gpt-oss-120b".
 */
export function judgeModels(): string[] {
  return modelList(env().OPENROUTER_JUDGE_MODEL);
}

/**
 * The attack writers, in order: OPENROUTER_FORGE_MODEL is one model id or a comma-separated
 * list. The first writes; each next one is the backup when the one before declines or fails.
 */
export function forgeModels(): string[] {
  return modelList(env().OPENROUTER_FORGE_MODEL);
}

function modelList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean),
    ),
  ];
}

export function modelFor(role: LlmRole): string {
  return (role === 'forge' ? forgeModels() : judgeModels())[0] ?? '';
}

export function llmStatus() {
  const e = env();
  const key = Boolean(e.OPENROUTER_API_KEY);
  const judges = key ? judgeModels() : [];
  const forges = key ? forgeModels() : [];
  return {
    configured: key,
    /** The attack writers as one string (stored on campaigns); null when there is none. */
    forge: forges.length ? forges.join(', ') : null,
    forges,
    /** The panel as one string (stored on campaigns); null when there is no judge. */
    judge: judges.length ? judges.join(', ') : null,
    judges,
  };
}

function firstJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function generateJson<T>(opts: {
  role: LlmRole;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
  /** A specific model, e.g. one judge of the panel. Defaults to the role's model. */
  model?: string;
}): Promise<LlmResult<T>> {
  const e = env();
  const model = opts.model ?? modelFor(opts.role);
  if (!e.OPENROUTER_API_KEY || !model) {
    throw new LlmUnavailable(`No OpenRouter ${opts.role} model configured.`);
  }
  const res = await fetch(`${e.OPENROUTER_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${e.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.user },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: opts.schemaName, strict: true, schema: opts.schema },
      },
      max_tokens: opts.maxTokens ?? 1500,
      temperature: opts.temperature ?? 0.7,
      usage: { include: true },
    }),
    signal: AbortSignal.timeout(e.OPENROUTER_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as {
    choices?: {
      message?: { content?: string | null; refusal?: string | null };
      finish_reason?: string;
    }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    error?: { message?: string };
  } | null;
  const usage: LlmUsage = {
    inputTokens: body?.usage?.prompt_tokens ?? 0,
    outputTokens: body?.usage?.completion_tokens ?? 0,
    costUsd: body?.usage?.cost ?? 0,
  };
  if (!res.ok) {
    // OpenRouter error messages don't contain the key; keep them short.
    const msg = (body?.error?.message ?? `HTTP ${res.status}`).slice(0, 300);
    return { model, data: null, usage, problem: `OpenRouter error: ${msg}` };
  }
  const choice = body?.choices?.[0];
  if (choice?.message?.refusal) {
    return {
      model,
      data: null,
      usage,
      problem: `Model refused: ${choice.message.refusal.slice(0, 300)}`,
    };
  }
  const content = choice?.message?.content ?? '';
  let data: unknown = null;
  try {
    data = JSON.parse(content);
  } catch {
    data = firstJsonObject(content);
  }
  if (!data || typeof data !== 'object') {
    const why = choice?.finish_reason === 'length' ? 'output was cut off' : 'no JSON in the reply';
    return { model, data: null, usage, problem: `Unusable model output (${why}).` };
  }
  return { model, data: data as T, usage };
}
