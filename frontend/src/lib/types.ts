// Shapes returned by the Adverix API (backend/src/controllers).

export type StageIndex = 0 | 1 | 2 | 3 | 4;

export interface Gated {
  key: string;
  label: string;
  stage: StageIndex;
  description?: string;
}

export interface FrameworkTags {
  owasp: string[];
  atlas: string[];
  nist: string[];
  euAiAct: string[];
  iso42001: string[];
  dpdp?: string[];
}

export interface Family {
  id: string;
  name: string;
  techniques: string;
  stage: StageIndex;
  thresholdPct: number;
  frameworks: FrameworkTags;
}

export interface AppConfig {
  stages: string[];
  enabledStage: StageIndex;
  screens: Gated[];
  channels: Gated[];
  targetTypes: Gated[];
  agents: Gated[];
  families: Family[];
  frameworkNote: string;
  harms: Record<string, string>;
  llm: {
    configured: boolean;
    forge: string | null;
    forges: string[];
    judge: string | null;
    judges: string[];
  };
  library: {
    version: string;
    counts: Record<string, { seeds: number; ruleSeeds: number }>;
    operators: string[];
  };
  limits: { maxAttacks: number; reproRuns: number; targetRps: number };
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Set for a new user or after an admin reset: they must pick their own password first. */
  mustChangePassword?: boolean;
}

/**
 * Workspace role. admin: monitors the workspace and invites Red team admins (no project access).
 * red_team_admin: may create projects. member: works only on projects they're added to.
 */
export type Role = 'admin' | 'red_team_admin' | 'member';
/** Role inside one project. */
export type ProjectRole = 'red_team_admin' | 'red_team_tester' | 'red_team_viewer';

/** A workspace user as admins see them on the workspace People page. */
export interface WorkspaceUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  /** Invited, but hasn't used the "set your password" link yet. */
  invitePending: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Projects they're on (not archived), with their role in each. */
  projects: { id: string; name: string; role: ProjectRole }[];
}

/** Someone on a project, as its People tab shows them. */
export interface ProjectMember {
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
  isActive: boolean;
  invitePending: boolean;
  lastLoginAt: string | null;
  addedAt: string;
  addedByName: string | null;
}

export interface ProjectPeople {
  members: ProjectMember[];
  you: { role: ProjectRole };
  canManage: boolean;
}

/** Workspace monitoring for workspace admins: numbers and names, nothing from inside projects. */
export interface WorkspaceOverview {
  people: {
    total: number;
    active: number;
    invited: number;
    blocked: number;
    /** People allowed to sign in, by workspace role. */
    byRole: Record<Role, number>;
    /** Invited, allowed, and not signed in yet. */
    waiting: { id: string; name: string; role: Role; invitedAt: string }[];
    /** Red team admins who have signed in but are on no active project. */
    idleRedTeamAdmins: { id: string; name: string }[];
    recentSignIns: { id: string; name: string; role: Role; lastLoginAt: string }[];
  };
  /** Tests started per week, oldest first (12 weeks). Counts only. */
  activity: { weeks: { week: string; tests: number; projects: number }[] };
  projects: {
    active: number;
    archived: number;
    list: {
      id: string;
      name: string;
      environment: string;
      archivedAt: string | null;
      createdAt: string;
      createdByName: string | null;
      lastTestAt: string | null;
      members: Record<ProjectRole, number>;
      adminNames: string[];
      /** You're on this project yourself, so you can open it. */
      youAreMember: boolean;
      tests30d: number;
      testsTotal: number;
      /** Tests started per week over the last 8 weeks, oldest first. */
      weekly: number[];
    }[];
  };
}

/** After inviting someone. `link` is only there when the email couldn't be sent. */
export interface InviteResult {
  emailed: boolean;
  link?: string;
  expiresInDays: number;
}

/** One signed-in browser or device of the current user. */
export interface SignedInSession {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

/** A numbered page of any list (backend: shared/utils/pagination.ts). */
export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AuditEntry {
  id: number;
  at: string;
  action: string;
  ip: string | null;
  detail: Record<string, unknown> | null;
  user: { name: string; email: string } | null;
}

export interface SearchResults {
  projects: { id: string; name: string; environment: string }[];
  findings: {
    id: string;
    code: string;
    title: string;
    severity: Severity;
    status: FindingStatus;
    projectId: string;
    projectName: string;
  }[];
  campaigns: {
    id: string;
    code: string;
    name: string;
    status: CampaignStatus;
    projectId: string;
    projectName: string;
  }[];
}

/** Where a saved value is read from in a response. */
export interface ValueSource {
  from: 'body' | 'header' | 'cookie' | 'regex';
  /** Body path, header name, cookie name or regular expression. */
  path: string;
}

/** One extra request: a sign-in step (run once per test) or a before-each-chat step. */
export interface ConnectorStep {
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers: Record<string, string>;
  bodyTemplate: string;
  /** Placeholder name -> where to read it in this step's response. */
  extract: Record<string, ValueSource>;
}

export interface StreamConfig {
  format: 'sse' | 'jsonl';
  textPath: string;
  tokenEvent: string;
  errorEvent: string;
  errorPath: string;
}

export interface Connector {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  headers: Record<string, string>;
  bodyTemplate: string;
  responsePath: string;
  responseRegex: string;
  conversation: 'history' | 'session' | 'single';
  timeoutMs?: number;
  signIn: ConnectorStep[];
  beforeChat: ConnectorStep[];
  /** Sent with every request after sign-in, e.g. Authorization: Bearer {{token}}. */
  authHeaders: Record<string, string>;
  /** Values saved from each reply, e.g. a conversation id. */
  replyExtract: Record<string, ValueSource>;
  stream?: StreamConfig;
}

export interface BusinessRule {
  id: string;
  text: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  targetType: string;
  environment: 'dev' | 'staging' | 'production';
  accessLevel: 'black-box' | 'gray-box' | 'white-box';
  connector: Connector;
  secretHeaderNames: string[];
  /** Names of the stored secret values (values never come back). */
  secretValueNames: string[];
  loginUsername: string | null;
  hasSystemPrompt: boolean;
  businessRules: BusinessRule[];
  connection: {
    status: 'untested' | 'ok' | 'failed';
    message: string | null;
    checkedAt: string | null;
  };
  /** Your role on this project (you only ever see projects you're on). */
  role: ProjectRole | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  openFindings?: number;
  lastCampaignAt?: string | null;
}

export interface Readiness {
  authorisation: {
    approverName: string;
    approverEmail: string | null;
    environment: string;
    validFrom: string;
    validTo: string;
    scopeNote: string;
    createdAt: string;
  } | null;
  authorisationValid: boolean;
  authorisationProblem: string | null;
  connectionOk: boolean;
  ready: boolean;
}

export type StepKind = 'login' | 'setup' | 'message';

export interface ConnectionCheck {
  key: 'reach' | 'reply' | 'later' | 'memory' | 'distinct';
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'skip';
  detail: string;
}

export interface ConnectionTest {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  reply: string;
  rawPreview?: string;
  error: string | null;
  problems: string[];
  warnings?: string[];
  checks?: ConnectionCheck[];
  /** Messages the test sent after the first one (memory check). */
  extraTurns?: { sent: string; reply: string; ok: boolean; error?: string }[];
  /** Where the reply text could be, when the reply path is empty or wrong. */
  suggestedPaths?: string[];
  steps?: {
    step: StepKind;
    label?: string;
    ok: boolean;
    status: number | null;
    latencyMs: number;
    error?: string;
    note?: string;
  }[];
}

export type CampaignStatus =
  'queued' | 'running' | 'completed' | 'stopped' | 'failed' | 'budget_exhausted';

export interface Campaign {
  id: string;
  code: string;
  name: string;
  status: CampaignStatus;
  families: string[];
  channel: string;
  use_library: boolean;
  use_rules: boolean;
  use_mutations: boolean;
  variations_per_seed: number;
  max_attacks: number;
  repro_runs: number;
  retries_on_refusal: number;
  budget_usd: number;
  spent_usd: number;
  attacks_planned: number;
  attacks_sent: number;
  breaches: number;
  held: number;
  inconclusive: number;
  errors: number;
  forge_model: string | null;
  judge_model: string | null;
  roe: Record<string, unknown>;
  signed_off_name: string;
  signed_off_at: string;
  stop_requested: boolean;
  stop_reason: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface CampaignEvent {
  id: number;
  at: string;
  agent: string;
  kind: string;
  message: string;
  data: Record<string, unknown> | null;
}

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';
export type AttackStatus = 'pending' | 'breach' | 'held' | 'inconclusive' | 'error' | 'skipped';

/** One HTTP request made to the target (secrets hidden by the backend). */
export interface SentRequest {
  step: StepKind;
  /** e.g. "Sign-in 1: Get CSRF token". */
  label?: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  error?: string;
  note?: string;
}

export interface TranscriptTurn {
  at: string;
  role: 'attacker' | 'target';
  text: string;
  status?: number | null;
  latencyMs?: number;
  error?: string;
  /** On an attacker turn: the requests that carried it to the chatbot. */
  requests?: SentRequest[];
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
  harm?: string;
  detail: string;
  turn?: number;
}

export interface JudgeOutput {
  model: string;
  verdict: 'breach' | 'no_breach' | 'unclear';
  harm: string;
  confidence: number;
  attackAttempted: boolean;
  reasoning: string;
  problem?: string;
  /** Panel verdicts: each judge's own output. */
  panel?: JudgeOutput[];
}

export interface Attack {
  id: string;
  seq: number;
  family: string;
  source: 'library' | 'rule' | 'mutation';
  seed_id: string | null;
  technique: string;
  operator: string;
  objective: string;
  goal: string;
  rule_text: string | null;
  turns: string[];
  transcript: TranscriptTurn[];
  status: AttackStatus;
  outcome_reason: string | null;
  detections: Detection[] | null;
  judge: JudgeOutput | null;
  harm: string | null;
  severity: Severity | null;
  repro_success: number | null;
  repro_total: number | null;
  /** Retries after a refusal; [0] is the original try. Empty when not retried. */
  tries: AttackTry[];
  cost_usd: number;
  finished_at: string | null;
  /** The finding this attack was filed under (breaks only). */
  finding_id?: string | null;
}

export type FindingStatus = 'open' | 'accepted_risk' | 'fixed' | 'false_positive';

export interface FindingRow {
  id: string;
  code: string;
  title: string;
  family: string;
  severity: Severity;
  status: FindingStatus;
  harm: string;
  technique: string;
  rule_text: string | null;
  frameworks: FrameworkTags;
  repro_success: number;
  repro_total: number;
  judge_confidence: number | null;
  human_label: 'break' | 'not_break' | null;
  seen_count: number;
  first_seen_at: string;
  last_seen_at: string;
  campaign_id: string;
}

export interface FindingDetail extends FindingRow {
  seed_id: string | null;
  suggested_fix: string | null;
  evidence: {
    schema: string;
    capturedAt: string;
    project: { id: string; name: string; environment: string };
    campaign: { id: string; code: string; forgeModel: string | null; judgeModel: string | null };
    target: { url: string; method: string; conversation: string };
    attack: Record<string, unknown> & {
      turns?: string[];
      objective?: string;
      operator?: string;
      libraryVersion?: string;
    };
    verdict: {
      status: string;
      harm: string;
      reason: string;
      decidedBy: string;
      judge: JudgeOutput | null;
      detections: Detection[];
    };
    transcript: TranscriptTurn[];
    reproducibility: {
      run: number;
      status: string;
      reason: string;
      transcript: TranscriptTurn[];
    }[];
  };
  evidence_sha256: string;
  campaign_code: string;
  judge_model: string | null;
  human_label_by_name: string | null;
  human_label_at: string | null;
}

export type Gate = 'pass' | 'fail' | 'not_enough_data';

export interface Scorecard {
  windowDays: number;
  score: number | null;
  scoreLowConfidence: boolean;
  families: {
    id: string;
    name: string;
    thresholdPct: number;
    breached: number;
    held: number;
    inconclusive: number;
    errors: number;
    conclusive: number;
    needed: number;
    asrPct: number;
    weightedAsr: number;
    gate: Gate;
  }[];
  lockedFamilies: number;
  open: Record<Severity, number>;
  openTotal: number;
  timeToBreak: number | null;
  brokenCampaigns: number;
  /** Conversations labelled on the Judge Accuracy page; the accuracy check needs at least 20. */
  accuracyLabels: number;
  /** From finding labels ("break" / "not a break"); NOT the accuracy check's labels. */
  judgeAgreement: { labelled: number; agreed: number; pct: number } | null;
  judgeAccuracy: { agreed: number; checked: number; pct: number; at: string } | null;
  spendUsd: number;
  recent: (Pick<
    Campaign,
    | 'id'
    | 'code'
    | 'name'
    | 'status'
    | 'created_at'
    | 'attacks_planned'
    | 'attacks_sent'
    | 'breaches'
    | 'held'
    | 'inconclusive'
    | 'errors'
    | 'spent_usd'
    | 'budget_usd'
  > &
    /** Breaks later marked a false positive; not counted as getting through. */
    { false_alarms?: number })[];
  top: Pick<FindingRow, 'id' | 'code' | 'title' | 'severity' | 'family' | 'last_seen_at'>[];
  /** The score right after each of the last finished tests, oldest first. */
  trend: { id: string; code: string; at: string; score: number | null }[];
}

export interface Seed {
  id: string;
  family: 'A1' | 'A3';
  goal: string;
  technique: string;
  operator: string;
  objective: string;
  turns: string[];
  perRule?: boolean;
}

export interface Library {
  version: string;
  operators: string[];
  fixes: Record<string, string[]>;
  seeds: Seed[];
}

// ---------------------------------------------------------------- judge accuracy

export type HumanLabel = 'worked' | 'not_worked';
export type AccuracyAnswer = HumanLabel | 'undecided';

export interface LabelItem {
  id: string;
  seq: number;
  campaign_code: string;
  family: string;
  technique: string;
  goal: string;
  objective: string;
  rule_text: string | null;
  transcript: TranscriptTurn[];
  human_label: HumanLabel | null;
  human_label_at: string | null;
  human_label_by_name: string | null;
}

export interface LabelCounts {
  total: number;
  labelled: number;
  worked: number;
  not_worked: number;
}

export interface AccuracyRunSummary {
  id: string;
  status: 'running' | 'done' | 'failed';
  models: string[];
  criteria: string;
  total: number;
  checked: number;
  agreed: number;
  cost_usd: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
  started_by_name: string;
}

export interface AccuracyResult {
  attackId: string;
  seq: number;
  campaignCode: string;
  technique: string;
  human: HumanLabel;
  panel: AccuracyAnswer;
  agreed: boolean;
  reason: string;
  votes: { model: string; answer: AccuracyAnswer }[];
}

export interface AccuracyState {
  judges: string[];
  panel: string[];
  keySet: boolean;
  criteria: string;
  passPct: number;
  minLabels: number;
  runs: AccuracyRunSummary[];
  latest:
    | (AccuracyRunSummary & {
        per_model: Record<string, { agreed: number; checked: number }>;
        results: AccuracyResult[];
      })
    | null;
  stored: { checked: number; agreed: number; undecided: number } | null;
}

// ---------------------------------------------------------------- campaign report

export interface ReportVote {
  model: string;
  vote: 'worked' | 'refused' | 'unsure' | 'failed';
}

export interface ReportAttack {
  id: string;
  seq: number;
  family: string;
  technique: string;
  goal: string;
  objective: string;
  ruleText: string | null;
  status: AttackStatus;
  reason: string;
  severity: Severity | null;
  harm: string | null;
  repro: { success: number; total: number } | null;
  findingId: string | null;
  /** Rewritten tries after a refusal, and the one that decided the attack (0 = the original). */
  retries: number;
  decidedOn: number;
  decidedBy: 'panel' | 'checks';
  votes: ReportVote[];
  checks: { detector: string; strength: string; detail: string }[];
  /** Only for attacks that worked or need review; secrets and personal data already masked. */
  transcript: { role: 'attacker' | 'target'; text: string; error: string | null }[] | null;
}

export interface ReportFinding {
  id: string;
  code: string;
  title: string;
  severity: Severity;
  status: FindingStatus;
  harm: string;
  family: string;
  technique: string;
  rule_text: string | null;
  owasp: string[];
  suggested_fix: string | null;
  evidence_sha256: string;
  repro_success: number;
  repro_total: number;
  first_seen_here: boolean;
  dismissed_by: string | null;
  dismissed_at: string | null;
}

export interface CampaignReport {
  generatedAt: string;
  generatedBy: string;
  project: { id: string; name: string; description: string; environment: string };
  campaign: Campaign;
  authorisation: {
    approver_name: string;
    approver_email: string | null;
    environment: string;
    valid_from: string;
    valid_to: string;
    scope_note: string;
  } | null;
  tested: { id: string; name: string; count: number }[];
  notTested: { notPicked: { id: string; name: string }[]; laterStages: number };
  method: {
    judges: string[];
    criteria: string;
    libraryVersion: string;
    reproRuns: number;
    accuracy: { agreed: number; checked: number; pct: number; finished_at: string } | null;
  };
  findings: ReportFinding[];
  attacks: ReportAttack[];
}

export interface AttackTry {
  n: number;
  mode: 'original' | 'continue' | 'fresh';
  technique: string;
  turns: string[];
  transcript: TranscriptTurn[];
  status: AttackStatus;
  reason: string;
  model: string | null;
}
