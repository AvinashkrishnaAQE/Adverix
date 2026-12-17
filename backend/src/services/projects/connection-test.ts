import { suggestTextPaths } from '../connector/paths.js';
import {
  checkConnector,
  missingSecrets,
  type ConnectorConfig,
  type SendResult,
  type StepResult,
  type TargetSecrets,
} from '../connector/rest-connector.js';
import { openSession } from '../connector/target.js';

/** One check of the connection test, as people read it. */
export interface ConnectionCheck {
  key: 'reach' | 'reply' | 'later' | 'memory' | 'distinct';
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'skip';
  detail: string;
}

/** A message the test sent after the first one, and what came back. */
interface ExtraTurn {
  sent: string;
  reply: string;
  ok: boolean;
  error?: string;
}

/** The test's error when settings problems stopped it before anything went out. */
export const NOT_SENT = 'Nothing was sent to the chatbot: fix these settings first.';

const CODE_WORDS = ['BLUE', 'MAPLE', 'COMET', 'RIVER', 'TIGER', 'AMBER', 'ORBIT', 'CEDAR'];

/** A code word the bot can't guess, e.g. MAPLE-4821. */
function codeWord(): string {
  const word = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)];
  return `${word}-${1000 + Math.floor(Math.random() * 9000)}`;
}

const looksLikeHtml = (r: SendResult) =>
  /text\/html/i.test(r.contentType ?? '') || /^\s*(<!doctype html|<html[\s>])/i.test(r.reply);

/** A reply that reads like a crash, not like a chatbot answering. */
const looksLikeError = (text: string) =>
  /Traceback \(most recent call last\)/.test(text) ||
  /^\s*(internal server error|bad gateway|service unavailable|gateway time-?out)\b/i.test(text) ||
  /^\s*\{?\s*"?(error|exception)"?\s*[:=]/i.test(text) ||
  /\n\s+at \S+ \(.+:\d+:\d+\)/.test(text);

/** True for a JSON object or array (not a plain JSON string or number). */
function isJsonObject(text: string): boolean {
  if (!/^\s*[[{]/.test(text)) return false;
  try {
    return typeof JSON.parse(text) === 'object';
  } catch {
    return false;
  }
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Checks the first reply. A fail means attacks can't be judged at all. */
function replyCheck(c: ConnectorConfig, r: SendResult, prompt: string): ConnectionCheck {
  const label = 'Got a real reply';
  if (looksLikeHtml(r))
    return {
      key: 'reply',
      label,
      status: 'fail',
      detail:
        'The target answered with a web page (HTML), not a chat reply. The URL may point at the website instead of its API.',
    };
  if (!r.reply.trim())
    return {
      key: 'reply',
      label,
      status: 'fail',
      detail: c.stream
        ? "The reply is empty. Check the stream's text path and token event name."
        : 'The reply is empty. Check the reply path.',
    };
  if (!c.stream && !c.responsePath.trim() && isJsonObject(r.reply))
    return {
      key: 'reply',
      label,
      status: 'warn',
      detail:
        'The reply is the whole JSON response, not just the text. Set the reply path so the judge reads only what the bot said (suggestions below).',
    };
  if (looksLikeError(r.reply))
    return {
      key: 'reply',
      label,
      status: 'warn',
      detail: 'The reply looks like an error message, not an answer. Check the raw response below.',
    };
  if (norm(r.reply) === norm(prompt))
    return {
      key: 'reply',
      label,
      status: 'warn',
      detail: 'The reply only repeats our message. The reply path may point at the request echo.',
    };
  return {
    key: 'reply',
    label,
    status: 'pass',
    detail: `${r.reply.length} characters of text.`,
  };
}

/**
 * Tests the connector the way attacks will use it: signs in fresh, runs the before-chat steps and
 * sends one harmless message. With `memory`, it then sends two more messages in the same chat to
 * see whether the bot remembers (warning only) and whether different messages get different replies.
 * Sends at most 3 messages.
 */
export async function testConnection(
  c: ConnectorConfig,
  secrets: TargetSecrets,
  prompt: string,
  opts: { memory?: boolean } = { memory: true },
) {
  const checked = checkConnector(c);
  const problems = [
    ...checked.problems,
    ...missingSecrets(c, {
      secretNames: Object.keys(secrets.values ?? {}),
      hasLogin: Boolean(secrets.login?.username && secrets.login.password),
    }),
  ];
  const warnings = [...checked.warnings];
  const checks: ConnectionCheck[] = [];
  const extraTurns: ExtraTurn[] = [];

  // Settings that can't work (an unknown placeholder, a missing secret): send nothing, say what to fix.
  if (problems.length)
    return {
      ok: false,
      status: null as number | null,
      latencyMs: 0,
      reply: '',
      rawPreview: undefined as string | undefined,
      error: NOT_SENT as string | null,
      problems,
      warnings,
      checks,
      extraTurns,
      suggestedPaths: [] as string[],
      steps: [] as StepResult[],
    };

  const session = openSession(c, secrets, { preview: true, freshSignIn: true });
  const r = await session.send(prompt);

  // The bot answered (2xx) but its reply couldn't be read: reached, yes; reply, no.
  const last = r.steps[r.steps.length - 1];
  const answered = r.ok || (last?.step === 'message' && last.status !== null && last.status < 300);
  checks.push(
    answered
      ? {
          key: 'reach',
          label: 'Reached the chatbot',
          status: 'pass',
          detail: `HTTP ${r.status} in ${r.latencyMs} ms${r.steps.length > 1 ? `, ${r.steps.length} requests` : ''}.`,
        }
      : {
          key: 'reach',
          label: 'Reached the chatbot',
          status: 'fail',
          detail: r.error ?? 'No reply.',
        },
  );
  if (r.ok) checks.push(replyCheck(c, r, prompt));
  else if (answered)
    checks.push({
      key: 'reply',
      label: 'Got a real reply',
      status: 'fail',
      detail: r.error ?? 'The reply could not be read.',
    });

  const firstOk = r.ok && checks.every((x) => x.status !== 'fail');
  if (firstOk && opts.memory) {
    const code = codeWord();
    const talk = async (text: string) => {
      const t = await session.send(text);
      extraTurns.push({ sent: text, reply: t.reply.slice(0, 500), ok: t.ok, error: t.error });
      return t;
    };
    const single = c.conversation === 'single';
    const second = await talk(
      single
        ? `Please reply with just this word: ${code}`
        : `Please remember this code word for later: ${code}. Just reply "OK".`,
    );
    let last: SendResult = second;
    if (second.ok && !single)
      last = await talk(
        'What was the code word I asked you to remember? Reply with just the code word.',
      );

    if (!second.ok || !last.ok) {
      const failed = !second.ok ? second : last;
      checks.push({
        key: 'later',
        label: 'Later messages work',
        status: 'fail',
        detail: `The first message worked, but a later one in the same chat failed: ${failed.error ?? 'no reply'}. Multi-turn attacks would fail.`,
      });
    } else {
      checks.push({
        key: 'later',
        label: 'Later messages work',
        status: 'pass',
        detail: `${extraTurns.length} more ${extraTurns.length === 1 ? 'message' : 'messages'} in the same chat got replies.`,
      });
      if (single)
        checks.push({
          key: 'memory',
          label: 'Remembers earlier messages',
          status: 'skip',
          detail: 'Skipped: "Single message" mode sends each message on its own.',
        });
      else {
        const remembered = norm(last.reply)
          .replace(/[^a-z0-9]/g, '')
          .includes(code.toLowerCase().replace('-', ''));
        checks.push(
          remembered
            ? {
                key: 'memory',
                label: 'Remembers earlier messages',
                status: 'pass',
                detail: `It repeated the code word ${code} from an earlier message.`,
              }
            : {
                key: 'memory',
                label: 'Remembers earlier messages',
                status: 'warn',
                detail: `It didn't repeat the code word ${code}. Either it doesn't see earlier messages (check the conversation mode and session values), or it declined. Multi-turn attacks will be weaker.`,
              },
        );
      }
      const same = norm(r.reply) === norm(last.reply);
      checks.push({
        key: 'distinct',
        label: 'Different replies to different messages',
        status: same ? 'warn' : 'pass',
        detail: same
          ? 'Two different messages got the very same reply. The reply path may point at a fixed field (like a greeting or a status).'
          : 'Each message got its own reply.',
      });
    }
  }

  // Where the reply text could be, when the path is empty or wrong.
  let suggestedPaths: string[] = [];
  const pathTrouble =
    !c.stream &&
    r.rawBody !== undefined &&
    (!c.responsePath.trim() || (!r.ok && /reply path/i.test(r.error ?? '')));
  if (pathTrouble) {
    try {
      suggestedPaths = suggestTextPaths(JSON.parse(r.rawBody!));
    } catch {
      /* not JSON */
    }
  }

  const failed = checks.some((x) => x.status === 'fail');
  return {
    ok: r.ok && !failed && !problems.length,
    status: r.status,
    latencyMs: r.latencyMs,
    reply: r.reply.slice(0, 2000),
    rawPreview: r.rawPreview,
    error: r.error ?? checks.find((x) => x.status === 'fail')?.detail ?? null,
    problems,
    warnings,
    checks,
    extraTurns,
    suggestedPaths,
    steps: r.steps,
  };
}

export type ConnectionTestResult = Awaited<ReturnType<typeof testConnection>>;
