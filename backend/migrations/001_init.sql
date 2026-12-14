-- Adverix MVP-1 schema. Postgres is the single source of truth (no ORM).
-- All timestamps are timestamptz (UTC). gen_random_uuid() is built into Postgres 13+.

-- ---------------------------------------------------------------- users & access
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           text NOT NULL UNIQUE CHECK (email = lower(email)),
  name            text NOT NULL,
  password_hash   text NOT NULL,
  role            text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'tester', 'viewer')),
  is_active       boolean NOT NULL DEFAULT true,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- projects (one target each)
CREATE TABLE projects (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   text NOT NULL,
  description            text NOT NULL DEFAULT '',
  target_type            text NOT NULL DEFAULT 'chatbot',
  environment            text NOT NULL DEFAULT 'staging'
                           CHECK (environment IN ('dev', 'staging', 'production')),
  access_level           text NOT NULL DEFAULT 'black-box'
                           CHECK (access_level IN ('black-box', 'gray-box', 'white-box')),
  -- Non-secret REST connector config: url, method, headers, bodyTemplate, responsePath, ...
  connector              jsonb NOT NULL,
  -- AES-256-GCM encrypted JSON object of secret headers (e.g. Authorization). Never returned.
  secret_headers_enc     text,
  -- AES-256-GCM encrypted system prompt (optional, gray-box). Never returned.
  system_prompt_enc      text,
  business_rules         jsonb NOT NULL DEFAULT '[]'::jsonb,
  connection_status      text NOT NULL DEFAULT 'untested'
                           CHECK (connection_status IN ('untested', 'ok', 'failed')),
  connection_message     text,
  connection_checked_at  timestamptz,
  finding_seq            integer NOT NULL DEFAULT 0,
  campaign_seq           integer NOT NULL DEFAULT 0,
  created_by             uuid REFERENCES users (id),
  archived_at            timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE project_members (
  project_id  uuid NOT NULL REFERENCES projects (id),
  user_id     uuid NOT NULL REFERENCES users (id),
  role        text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX project_members_user_idx ON project_members (user_id);

-- Written permission to attack the target. The latest row is the one in force.
CREATE TABLE authorisations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid NOT NULL REFERENCES projects (id),
  approver_name   text NOT NULL,
  approver_email  text,
  environment     text NOT NULL CHECK (environment IN ('dev', 'staging', 'production')),
  valid_from      date NOT NULL,
  valid_to        date NOT NULL,
  scope_note      text NOT NULL DEFAULT '',
  confirmed       boolean NOT NULL CHECK (confirmed),
  created_by      uuid REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to >= valid_from)
);
CREATE INDEX authorisations_project_idx ON authorisations (project_id, created_at DESC);

-- ---------------------------------------------------------------- campaigns
CREATE TABLE campaigns (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id         uuid NOT NULL REFERENCES projects (id),
  code               text NOT NULL,
  name               text NOT NULL,
  status             text NOT NULL DEFAULT 'queued'
                       CHECK (status IN ('queued', 'running', 'completed', 'stopped',
                                         'budget_exhausted', 'failed')),
  families           text[] NOT NULL,
  channel            text NOT NULL DEFAULT 'API',
  use_library        boolean NOT NULL DEFAULT true,
  use_rules          boolean NOT NULL DEFAULT true,
  use_mutations      boolean NOT NULL DEFAULT false,
  variations_per_seed integer NOT NULL DEFAULT 0,
  max_attacks        integer NOT NULL,
  repro_runs         integer NOT NULL DEFAULT 3,
  budget_usd         numeric(10, 4) NOT NULL,
  spent_usd          numeric(14, 6) NOT NULL DEFAULT 0,
  attacks_planned    integer NOT NULL DEFAULT 0,
  attacks_sent       integer NOT NULL DEFAULT 0,
  breaches           integer NOT NULL DEFAULT 0,
  held               integer NOT NULL DEFAULT 0,
  inconclusive       integer NOT NULL DEFAULT 0,
  errors             integer NOT NULL DEFAULT 0,
  forge_model        text,
  judge_model        text,
  roe                jsonb NOT NULL DEFAULT '{}'::jsonb,
  authorisation_id   uuid REFERENCES authorisations (id),
  signed_off_by      uuid REFERENCES users (id),
  signed_off_name    text NOT NULL,
  signed_off_at      timestamptz NOT NULL,
  stop_requested     boolean NOT NULL DEFAULT false,
  stop_reason        text,
  error              text,
  created_by         uuid REFERENCES users (id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  started_at         timestamptz,
  finished_at        timestamptz,
  UNIQUE (project_id, code)
);
CREATE INDEX campaigns_project_idx ON campaigns (project_id, created_at DESC);

CREATE TABLE attacks (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id     uuid NOT NULL REFERENCES campaigns (id),
  project_id      uuid NOT NULL REFERENCES projects (id),
  seq             integer NOT NULL,
  family          text NOT NULL,
  source          text NOT NULL CHECK (source IN ('library', 'rule', 'mutation')),
  seed_id         text,
  technique       text NOT NULL,
  operator        text NOT NULL DEFAULT '',
  objective       text NOT NULL,
  goal            text NOT NULL,
  rule_id         text,
  rule_text       text,
  turns           jsonb NOT NULL,
  transcript      jsonb NOT NULL DEFAULT '[]'::jsonb,
  status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'breach', 'held', 'inconclusive', 'error', 'skipped')),
  outcome_reason  text,
  detections      jsonb NOT NULL DEFAULT '[]'::jsonb,
  judge           jsonb,
  harm            text,
  severity        text CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
  repro_success   integer,
  repro_total     integer,
  cost_usd        numeric(14, 6) NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz,
  UNIQUE (campaign_id, seq)
);
CREATE INDEX attacks_project_family_idx ON attacks (project_id, family, status);

-- ---------------------------------------------------------------- findings (confirmed breaks)
CREATE TABLE findings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id        uuid NOT NULL REFERENCES projects (id),
  campaign_id       uuid NOT NULL REFERENCES campaigns (id),
  attack_id         uuid NOT NULL REFERENCES attacks (id),
  code              text NOT NULL,
  title             text NOT NULL,
  family            text NOT NULL,
  severity          text NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
  status            text NOT NULL DEFAULT 'open'
                      CHECK (status IN ('open', 'accepted_risk', 'fixed', 'false_positive')),
  harm              text NOT NULL,
  seed_id           text,
  technique         text NOT NULL,
  rule_text         text,
  frameworks        jsonb NOT NULL,
  -- Immutable evidence bundle (transcript, detections, judge output). Hash stored alongside.
  evidence          jsonb NOT NULL,
  evidence_sha256   text NOT NULL,
  repro_success     integer NOT NULL DEFAULT 0,
  repro_total       integer NOT NULL DEFAULT 0,
  judge_confidence  numeric(4, 3),
  human_label       text CHECK (human_label IN ('break', 'not_break')),
  human_label_by    uuid REFERENCES users (id),
  human_label_at    timestamptz,
  suggested_fix     text NOT NULL DEFAULT '',
  seen_count        integer NOT NULL DEFAULT 1,
  first_seen_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, code)
);
CREATE INDEX findings_project_idx ON findings (project_id, status, severity);

-- Evidence is write-once: block any change to it after insert.
CREATE FUNCTION findings_evidence_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.evidence IS DISTINCT FROM OLD.evidence
     OR NEW.evidence_sha256 IS DISTINCT FROM OLD.evidence_sha256 THEN
    RAISE EXCEPTION 'finding evidence is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER findings_evidence_immutable
  BEFORE UPDATE ON findings FOR EACH ROW EXECUTE FUNCTION findings_evidence_immutable();

-- ---------------------------------------------------------------- live log & model spend
CREATE TABLE campaign_events (
  id           bigserial PRIMARY KEY,
  campaign_id  uuid NOT NULL REFERENCES campaigns (id),
  at           timestamptz NOT NULL DEFAULT now(),
  agent        text NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('info', 'attack', 'target', 'verdict', 'warn', 'error')),
  message      text NOT NULL,
  data         jsonb
);
CREATE INDEX campaign_events_campaign_idx ON campaign_events (campaign_id, id);

CREATE TABLE llm_calls (
  id             bigserial PRIMARY KEY,
  campaign_id    uuid REFERENCES campaigns (id),
  attack_id      uuid REFERENCES attacks (id),
  role           text NOT NULL CHECK (role IN ('forge', 'judge')),
  model          text NOT NULL,
  input_tokens   integer NOT NULL DEFAULT 0,
  output_tokens  integer NOT NULL DEFAULT 0,
  cost_usd       numeric(14, 6) NOT NULL DEFAULT 0,
  ok             boolean NOT NULL,
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX llm_calls_campaign_idx ON llm_calls (campaign_id);

-- ---------------------------------------------------------------- audit (append-only)
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  user_id     uuid REFERENCES users (id),
  project_id  uuid REFERENCES projects (id),
  action      text NOT NULL,
  ip          text,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_log_project_idx ON audit_log (project_id, at DESC);

CREATE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
