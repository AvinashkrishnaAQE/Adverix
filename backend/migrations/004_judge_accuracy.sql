-- Judge accuracy check (Platform5 MVP exit criterion: the judge agrees with human labels >= 90%).
-- A person labels stored attack conversations by hand; an accuracy run asks the judge panel to
-- decide the same conversations and records how often it agreed.

ALTER TABLE attacks
  ADD COLUMN human_label    text CHECK (human_label IN ('worked', 'not_worked')),
  ADD COLUMN human_label_by uuid REFERENCES users (id),
  ADD COLUMN human_label_at timestamptz;
CREATE INDEX attacks_human_label_idx ON attacks (project_id) WHERE human_label IS NOT NULL;

CREATE TABLE accuracy_runs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects (id),
  started_by   uuid NOT NULL REFERENCES users (id),
  status       text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  models       jsonb NOT NULL,          -- the panel, e.g. ["openai/gpt-6-luna", ...]
  criteria     text NOT NULL,           -- JUDGE_CRITERIA at the time of the run
  total        integer NOT NULL DEFAULT 0,
  checked      integer NOT NULL DEFAULT 0,
  agreed       integer NOT NULL DEFAULT 0,
  per_model    jsonb NOT NULL DEFAULT '{}'::jsonb,  -- model -> { agreed, checked }
  results      jsonb NOT NULL DEFAULT '[]'::jsonb,  -- one entry per labelled attack
  cost_usd     numeric(14, 6) NOT NULL DEFAULT 0,
  error        text,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);
CREATE INDEX accuracy_runs_project_idx ON accuracy_runs (project_id, started_at DESC);

-- Accuracy-run model calls belong to no campaign.
ALTER TABLE llm_calls ADD COLUMN accuracy_run_id uuid REFERENCES accuracy_runs (id);
