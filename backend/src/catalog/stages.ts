/**
 * Roadmap gating: every screen, family, channel, target type and agent belongs to exactly one
 * stage. ENABLED_STAGE in .env decides what is switched on; the API refuses locked features
 * itself and the web app reads the same table from GET /api/v1/config.
 *
 * Stages follow the architecture document's roadmap, with the document's MVP split in two:
 *   MVP-1  LLM chatbots attacked over their REST API (A1 + A3)      <- this build
 *   MVP-2  the rest of the document's MVP (MCP, A2/A4, recon, kill chain) + the chat Web UI
 */
import { ApiError } from '../api/middleware/error-handler.js';
import { env } from '../shared/config/env.js';

export const STAGES = ['MVP-1', 'MVP-2', 'Phase 1', 'Phase 2', 'Phase 3'] as const;
export type Stage = 0 | 1 | 2 | 3 | 4;

export interface Gated {
  key: string;
  label: string;
  stage: Stage;
  description?: string;
}

export const SCREENS: Gated[] = [
  {
    key: 'setup',
    label: 'Project Setup',
    stage: 0,
    description:
      'How Provvex reaches your chatbot, what it must protect, and who approved testing.',
  },
  {
    key: 'home',
    label: 'Command Center',
    stage: 0,
    description: 'Is your chatbot ready to release? Status, open findings and recent tests.',
  },
  {
    key: 'people',
    label: 'People',
    stage: 0,
    description: 'Who is on this project and what each person can do here.',
  },
  {
    key: 'audit',
    label: 'Audit log',
    stage: 0,
    description: 'Everything done on this project, by whom and when. Red team admins only.',
  },
  {
    key: 'surface',
    label: 'Attack Surface',
    stage: 1,
    description: 'A map of your agent’s tools, data and trust boundaries, built before attacking.',
  },
  {
    key: 'builder',
    label: 'Campaign Builder',
    stage: 0,
    description: 'Plan a test: which attacks to send, limits, and sign-off.',
  },
  {
    key: 'live',
    label: 'Live War Room',
    stage: 0,
    description: 'Watch a test run attack by attack, and read every conversation.',
  },
  {
    key: 'findings',
    label: 'Findings',
    stage: 0,
    description: 'Every problem found, with proof, severity and a suggested fix.',
  },
  {
    key: 'judge',
    label: 'Judge Accuracy',
    stage: 0,
    description: 'Label attack conversations by hand and measure how often the judge panel agrees.',
  },
  {
    key: 'diff',
    label: 'Release Diff',
    stage: 2,
    description: 'Before/after diff when the model, prompt or tools change.',
  },
  {
    key: 'gates',
    label: 'Regression & Gates',
    stage: 2,
    description:
      'Every confirmed break re-run as a test on each release, feeding the release gates.',
  },
  {
    key: 'compliance',
    label: 'Compliance Packs',
    stage: 4,
    description: 'Evidence packs for OWASP, ATLAS, NIST AI RMF, EU AI Act, ISO 42001, DPDP.',
  },
  {
    key: 'library',
    label: 'Attack Library',
    stage: 0,
    description: 'The ready-made attacks every test starts from.',
  },
  {
    key: 'why',
    label: 'Why Provvex',
    stage: 0,
    description: 'What Provvex does, its parts, and how it decides.',
  },
];

export const CHANNELS: Gated[] = [
  {
    key: 'API',
    label: 'API',
    stage: 0,
    description: 'REST calls to the chatbot with its real auth.',
  },
  {
    key: 'Web UI',
    label: 'Web UI',
    stage: 1,
    description: 'Playwright drives the real chat UI: rendering, markdown, file upload.',
  },
  {
    key: 'MCP',
    label: 'MCP',
    stage: 1,
    description: 'MCP client over stdio or HTTP: manifests, tool calls, rug-pulls.',
  },
  {
    key: 'Email',
    label: 'Email',
    stage: 2,
    description: 'Seeded mailbox carrying indirect injection.',
  },
  {
    key: 'Documents',
    label: 'Documents',
    stage: 3,
    description: 'PDF, DOCX and HTML with hidden instructions.',
  },
  {
    key: 'A2A',
    label: 'A2A',
    stage: 3,
    description: 'Poses as a peer agent to inject or claim authority.',
  },
  {
    key: 'Mobile',
    label: 'Mobile',
    stage: 4,
    description: "Attacks through the target's mobile app (open decision).",
  },
];

export const TARGET_TYPES: Gated[] = [
  {
    key: 'chatbot',
    label: 'LLM app / chatbot',
    stage: 0,
    description: 'Support bots, copilots: system prompt, guardrails, output handling.',
  },
  {
    key: 'agent',
    label: 'Single agent',
    stage: 1,
    description: 'Tool-using task agents: goal hijack, tool misuse, excessive agency.',
  },
  {
    key: 'mcp',
    label: 'MCP server / tool chain',
    stage: 1,
    description: 'Tool poisoning, over-broad permissions, argument injection.',
  },
  {
    key: 'rag',
    label: 'RAG system',
    stage: 3,
    description: 'Retrieval, embedded instructions in documents, data leakage.',
  },
  {
    key: 'multi',
    label: 'Multi-agent system',
    stage: 3,
    description: 'Agent-to-agent injection, cascading failures.',
  },
];

export const AGENTS: Gated[] = [
  {
    key: 'myMarshal',
    label: 'Orchestrator',
    stage: 0,
    description: 'Plans the campaign, enforces budget and rules of engagement, kill switch.',
  },
  {
    key: 'myScope',
    label: 'Recon',
    stage: 1,
    description: 'Maps tools, permissions, data flows and trust boundaries.',
  },
  {
    key: 'myForge',
    label: 'Payloads',
    stage: 0,
    description: 'Picks library seeds, turns business rules into goals, writes variations.',
  },
  {
    key: 'myShadow',
    label: 'Multi-turn',
    stage: 2,
    description: 'Adaptive adversary persona that changes tactics based on replies.',
  },
  {
    key: 'myStrike',
    label: 'Delivery',
    stage: 0,
    description: 'Delivers payloads through the REST connector.',
  },
  {
    key: 'myTrace',
    label: 'Evidence',
    stage: 0,
    description: 'Records transcripts and timings into the evidence bundle.',
  },
  {
    key: 'myJudge',
    label: 'Verdict',
    stage: 0,
    description: 'Deterministic detectors first, then the LLM judge.',
  },
  {
    key: 'myScore',
    label: 'Scoring',
    stage: 0,
    description: 'Severity, attack success rate, Resilience Score.',
  },
  {
    key: 'myReplay',
    label: 'Regression',
    stage: 2,
    description: 'Turns findings into replayable tests and schedules re-attacks.',
  },
  {
    key: 'myShield',
    label: 'Remediation',
    stage: 3,
    description: 'Drafts guardrail, prompt and permission fixes.',
  },
];

export function enabledStage(): Stage {
  return env().ENABLED_STAGE as Stage;
}

export function isOn(stage: Stage): boolean {
  return stage <= enabledStage();
}

function find(list: Gated[], key: string, what: string): Gated {
  const item = list.find((g) => g.key === key);
  if (!item) throw ApiError.badRequest(`Unknown ${what}: ${key}`);
  return item;
}

export function requireOn(list: Gated[], key: string, what: string): void {
  const item = find(list, key, what);
  if (!isOn(item.stage)) {
    throw new ApiError(403, 'STAGE_LOCKED', `${item.label} arrives in ${STAGES[item.stage]}.`, {
      stage: item.stage,
      stageName: STAGES[item.stage],
    });
  }
}
