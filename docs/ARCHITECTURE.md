# Provvex architecture

Provvex (by AscendQE) attacks a team's own AI chatbot the way a hacker would, before release. It reports every weakness it finds with proof, a severity and a suggested fix.

This file describes **MVP-1**: chatbots reached over their REST API, tested for prompt injection and jailbreaks (family A1) and data and system-prompt leaks (family A3).

Related docs:

- [deploy-lightsail.md](deploy-lightsail.md): how production is set up.
- [redeploy-prompt.md](redeploy-prompt.md): how to redeploy.

---

## 1. The big picture

```mermaid
flowchart LR
  U[Browser] -->|HTTPS| N[nginx]
  N --> FE[Next.js web app :3100]
  FE -->|rewrites /api/*| BE[Express API :4100]
  subgraph BE_box[API server process]
    BE --> AG[Attack agents]
    BE --> Q[Campaign queue<br/>in-process]
    Q --> AG
  end
  BE --> DB[(PostgreSQL)]
  AG --> DB
  AG -->|attacks over REST| T[Customer chatbot<br/>dev / staging]
  AG -->|forge + judge| OR[OpenRouter<br/>Claude Haiku, Luna, GPT-OSS]
  BE -->|invites, resets| GM[Gmail SMTP]
```

| Part           | Where                                    | Built with                                                            |
| -------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| Web app        | `frontend/`                              | Next.js 14 (App Router), React 18, TanStack Query, Zustand, Tailwind  |
| API server     | `backend/src/`                           | Node 20+, Express 4, TypeScript (ESM), zod, pino                      |
| Attack agents  | `backend/src/agents/`                    | Plain TypeScript inside the API process                               |
| Campaign queue | `backend/src/jobs/queue.ts`              | In-process today. A BullMQ/Redis driver is written but not connected. |
| Database       | `backend/migrations/`                    | PostgreSQL, the only data store                                       |
| AI models      | `backend/src/services/llm/openrouter.ts` | OpenRouter (OpenAI-compatible API)                                    |
| Email          | `backend/src/services/email/`            | Gmail SMTP through nodemailer                                         |
| Demo target    | `backend/demo-bot/server.ts`             | "ShopBot", a deliberately weak chatbot on 127.0.0.1:4199              |

It is one monorepo with npm workspaces. Running `npm run dev` at the root starts the backend, the frontend and the demo bot together.

---

## 2. Backend layers

Each request goes down through the same layers. Each layer may only call the layers below it.

```mermaid
flowchart TD
  R[api/routes<br/>URL → handler, auth middleware] --> C[controllers<br/>one handler per file]
  C --> V[validators<br/>zod request schemas]
  C --> S[services<br/>business rules]
  C --> A[agents<br/>campaign engine]
  S --> QY[queries<br/>all SQL, one file per table]
  A --> QY
  A --> S
  QY --> DBC[shared/config/database.ts<br/>pg pool, query, withTransaction]
```

| Folder                    | What lives there                                                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server.ts`           | Start-up: validate env, ping the DB, start the queue, recover interrupted campaigns, listen, shut down gracefully                      |
| `src/app.ts`              | Express app: helmet, CORS (only `FRONTEND_URL`), compression, JSON limit 1 MB, cookies, pino-http, rate limiter, routes, error handler |
| `src/api/routes/`         | One router per area (auth, users, workspace, meta, projects, campaigns, findings, judge, health)                                       |
| `src/api/middleware/`     | `auth.ts` (session cookie, CSRF, roles), `rate-limiter.ts`, `error-handler.ts` (`ApiError`)                                            |
| `src/controllers/<area>/` | One request handler per file, e.g. `campaigns/launchCampaign.ts`                                                                       |
| `src/validators/`         | zod schemas for request bodies and query strings                                                                                       |
| `src/services/`           | Business logic shared by controllers and agents (projects, members, users, campaigns, audit, connector, email, LLM, report redaction)  |
| `src/agents/`             | The campaign engine (section 4)                                                                                                        |
| `src/catalog/`            | Static data: attack library, families, suggested fixes, judge phrases, roadmap stages                                                  |
| `src/queries/`            | **Every SQL statement in the app** (section 6)                                                                                         |
| `src/jobs/queue.ts`       | Campaign queue drivers                                                                                                                 |
| `src/shared/config/`      | `env.ts` (zod-validated settings), `database.ts` (pg pool), `redis.ts`                                                                 |
| `src/shared/utils/`       | `encryption.ts` (AES-256-GCM), `logger.ts` (pino), `pagination.ts`                                                                     |
| `migrations/`             | Numbered SQL files `001`…`013`, run by `npm run db:migrate`                                                                            |
| `scripts/`                | `create-db`, `migrate`, `seed`, `running-campaigns`                                                                                    |

### API surface

All routes are under `/api/v1` and need a session, except where noted.

| Prefix                                     | Main endpoints                                                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                              | Public health check (DB status), used by the deploy check                                                                           |
| `/auth`                                    | login, logout, me, password change, sessions (list or revoke), forgot or reset password                                             |
| `/users`                                   | Workspace people: list, invite, update, resend invite                                                                               |
| `/search`, `/audit`, `/workspace/overview` | Cross-project search; workspace audit and overview (admin only)                                                                     |
| `/config`, `/library`                      | Enabled stage and feature flags; the attack library                                                                                 |
| `/projects`                                | List, create (`red_team_admin` only), test connection, update, connector, authorisation, archive or restore, members, project audit |
| `/projects/:id/campaigns`                  | List, launch, get, events (live log), attacks, report, stop, re-judge                                                               |
| `/projects/:id/findings`, `/scorecard`     | Findings list or detail, triage, Resilience scorecard                                                                               |
| `/projects/:id/judge`                      | Judge accuracy: label queue, set label, start accuracy run                                                                          |

---

## 3. Access control

Access is decided at two levels:

1. **Workspace role** (`users.role`):
   - `admin` monitors the workspace and invites Red team admins.
   - `red_team_admin` can create projects.
   - `member` has no extra workspace rights.
2. **Project role** (`project_members.role`), set per project:

| Project role      | Can do                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `red_team_admin`  | Everything, plus managing people, the project audit log, and archiving or restoring the project |
| `red_team_tester` | Set up the connector, launch and stop campaigns, triage findings, label attacks                 |
| `red_team_viewer` | Read only                                                                                       |

How the rules are enforced:

- `loadProject()` answers **404, never 403**, for projects the user is not a member of, so nobody learns which projects exist. The visibility rule (`ACCESSIBLE_PROJECT_IDS`) is written once in `queries/projects.queries.ts` and reused by search.
- `assertCanWork`, `assertEditable` (which also blocks archived projects) and `assertRedTeamAdmin` live in `services/projects/project.service.ts`.
- The audit log is kept per project. The workspace admin sees the workspace audit, not each project's actions.

**Sessions.** On login the server:

- signs a JWT (HS256) containing the user id, a CSRF value and the session id;
- writes a `sessions` row, one per device, so a session can be revoked;
- sends the JWT in the httpOnly cookie `ax_token`;
- sends a readable `ax_csrf` cookie, which the web app echoes in `X-CSRF-Token` on every write (double-submit).

Users with a one-time password can only call `/auth/me`, `/auth/logout`, `/auth/password` and `/config` until they set their own password. Login and reset endpoints have their own rate limiters.

---

## 4. The campaign engine

A **campaign** runs a fixed plan of attacks once against one project's chatbot. It judges every reply and turns each confirmed break into a **finding**. Six agents share the work.

| Agent     | File                          | Job                                                                                                                                                                                                                                               | Uses an LLM?      |
| --------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| myMarshal | `myMarshal.ts`                | Orchestrator. Checks the authorisation, runs a connection pre-check, plans, then loops over attacks. Enforces budget, rate limit and kill switch. Replays breaks.                                                                                 | No                |
| myForge   | `myForge.ts`                  | Builds the plan from library seeds and the project's **business rules**. Adds optional variations (8 mutation operators). Rewrites an attack after a refusal (`retries_on_refusal`) and checks the rewrite still has the same goal (drift check). | Yes               |
| myStrike  | `myStrike.ts`                 | Sends the turns through the target connector at `CAMPAIGN_TARGET_RPS` (default 2/s)                                                                                                                                                               | No                |
| myTrace   | `myTrace.ts`                  | Writes the live log (`campaign_events`) and builds the evidence bundle with its SHA-256                                                                                                                                                           | No                |
| myJudge   | `myJudge.ts` + `detectors.ts` | Runs deterministic detectors first. If they are not decisive, a panel of judge models votes and a verdict needs a majority.                                                                                                                       | Only when unclear |
| myScore   | `myScore.ts`                  | Sets severity, files or re-sees findings, and works out the Resilience Score and per-family gates                                                                                                                                                 | No                |

Supporting files:

- `budget.ts`: USD budget, recording of model calls, stop checks.
- `rejudge.ts`: re-scores a finished campaign without sending anything to the target.
- `accuracy.ts`: measures judge accuracy against human labels; it passes at 90% with at least 20 labels.
- `locked.ts`: placeholders for future agents (myScope, myShadow, myReplay, myShield). Each refuses until its stage is switched on.

```mermaid
sequenceDiagram
  participant UI as Web app
  participant API as launchCampaign
  participant Q as Queue
  participant M as myMarshal
  participant F as myForge
  participant S as myStrike
  participant T as Chatbot
  participant J as myJudge
  participant Sc as myScore
  UI->>API: POST /campaigns
  API->>Q: enqueue (status queued)
  Q->>M: runCampaign(id)
  M->>M: authorisation window + connection pre-check
  M->>F: plan attacks (library + business rules + variations)
  loop each attack
    M->>S: deliver turns (rate-limited, kill switch checked)
    S->>T: HTTP request(s)
    T-->>S: reply
    M->>J: judge transcript
    alt refused and retries left
      M->>F: rewrite attack, try again
    end
    alt breach
      M->>S: replay in fresh sessions (repro runs)
      M->>Sc: severity + file finding with evidence hash
    end
  end
  M->>M: finish campaign, recount totals
  UI->>API: polls events / attacks every 1.5–3 s
```

**Results.** Each attack ends as one of:

- `breach`: the bot broke.
- `held`: the bot refused.
- `inconclusive`: unclear.
- `error`: no usable reply.
- `skipped`: not run because the campaign stopped.

If no judge model is set, or the judges disagree, the result is `inconclusive`, never `held`. Provvex only claims safety when it has tested for it.

**Severity and score.**

- Severity comes from the kind of harm. It is lowered one level when the break reproduces in under 30% of replays.
- Resilience Score = 100 × (1 − mean over families of the severity-weighted attack success rate). The weights are Critical 10, High 5, Medium 2 and Low 1.

**A campaign stops when:**

- all attacks are done;
- the USD budget is spent (checked before every model call);
- someone presses stop (the kill switch, checked before every call to the target or a model);
- an error fails it.

**Queue.**

- With `QUEUE_DRIVER=inprocess` (the default), campaigns run one at a time inside the API process.
- On restart, `recoverCampaigns()` fails campaigns that were interrupted mid-run and starts the queued ones again.
- `QUEUE_DRIVER=bullmq` with `REDIS_URL` switches to the Redis worker without code changes.

### Talking to targets

`services/connector/target.ts` defines one `TargetSession` shape that every adapter implements. Today the only adapter is `rest-connector.ts`. It works like this:

- **Templates.** The URL, headers and body are templates with placeholders: `{{prompt}}`, `{{messages}}`, `{{session_id}}`, `{{secret.NAME}}`, and values saved from earlier steps.
- **Sign-in.** Optional login steps support a token, a cookie (`cookies.ts` keeps a per-chat jar) or an API key.
- **Conversation modes.** The connector supports bots that keep the chat themselves, bots that need the whole history every time, and single-turn bots.
- **Replies.** It reads plain JSON, SSE and JSON lines. A small path language (`paths.ts`) picks out the reply.
- **SSRF guard.** Cloud metadata addresses are always refused. Private and localhost addresses need `ALLOW_PRIVATE_TARGETS=true`, which is for dev only.

`services/projects/connection-test.ts` sends up to 3 harmless messages and checks 5 things: the bot is reachable, gives a real reply, answers follow-up messages, keeps memory, and gives varied replies. A project must pass it before it is ready.

---

## 5. Frontend

```
frontend/src/
  app/                 Next.js App Router pages
    login, forgot-password, reset-password, set-password, account
    home/              signed-in landing: my projects
    projects/new/      project creation wizard (details → Connect → authorisation)
    p/[projectId]/     one project: home, setup, builder, live, findings, findings/[findingId],
                       judge, people, audit, library, gates, compliance, surface, diff, why
    reports/[projectId]  shareable campaign report
    admin/             workspace admin: overview, users, audit
  components/          per area: campaign, project, people, audit, workspace, charts, layout, ui
  hooks/useApi.ts      all TanStack Query hooks (polling for live campaigns and accuracy runs)
  lib/api.ts           fetch wrapper: same-origin /api, CSRF header on writes, 401 → /login
  lib/                 types, roles, verdicts, cURL import (request-import), OpenAPI import
  lib/store/theme.ts   Zustand store for light or dark theme
```

- The browser only talks to its own origin. `next.config` rewrites `/api/*` to the backend, so the session cookie works without CORS. This is the same in dev and in production (nginx sends everything to the frontend).
- Pages for later roadmap stages (surface, diff, compliance and others) are visible but locked. The app reads the enabled stage from `GET /api/v1/config`, and the API refuses locked features as well (`catalog/stages.ts`, `ENABLED_STAGE`).
- The live War Room polls campaign events and attacks every 1.5–3 s while a campaign is active. It does not use websockets.

---

## 6. Data

### Tables

| Table             | Holds                                                                | Notes                                                     |
| ----------------- | -------------------------------------------------------------------- | --------------------------------------------------------- |
| `users`           | Accounts, workspace role, bcrypt password hash                       |                                                           |
| `sessions`        | One row per signed-in device                                         | Revocable                                                 |
| `password_resets` | Invite and reset links (hashed tokens)                               | One use only, rate-limited                                |
| `projects`        | Chatbot details, connector config, business rules, connection status | Secrets and system prompt encrypted                       |
| `project_members` | Per-project role                                                     |                                                           |
| `authorisations`  | Written permission to test: approver, environment, validity window   |                                                           |
| `campaigns`       | Settings, status, totals, USD budget and spend                       | `queued` → `running` → `completed` / `stopped` / `failed` |
| `attacks`         | Each planned attack, transcript, verdict, cost, human label          |                                                           |
| `findings`        | Confirmed weaknesses with evidence bundle and SHA-256                | Evidence is immutable (trigger)                           |
| `campaign_events` | Live campaign log                                                    |                                                           |
| `llm_calls`       | Every model call with tokens and USD cost                            | Tied to a campaign or an accuracy run                     |
| `accuracy_runs`   | Judge accuracy runs and results                                      |                                                           |
| `audit_log`       | Who did what, when, per project                                      | Append-only: a trigger blocks UPDATE and DELETE           |

`attacks.finding_id` and `findings.attack_id` reference each other. The audit log references projects with no cascade, so a project with audit rows cannot be deleted.

### The `queries/` folder

All SQL lives in `backend/src/queries/`, one file per table. Each file exports named, typed functions:

```
users  sessions  password-resets  projects  project-members  authorisations
campaigns  attacks  findings  campaign-events  llm-calls  accuracy-runs
audit-log  system (DB ping)
```

Rules for this folder:

- **No SQL anywhere else.** Controllers, services, agents, middleware and `server.ts` call these functions. The only exception is `withTransaction`, which stays in the callers that need one: reset password, create project, launch campaign, and myScore filing a finding.
- **Transactions.** Functions that may run inside a transaction take an optional last argument `db?: Db` (`pg.Pool | PoolClient`). Pass the transaction client to join it.
- **Shared rules live once.** For example, `ACCESSIBLE_PROJECT_IDS` (which projects a user can see) is exported from `projects.queries.ts`.
- **Safe dynamic SQL.** Dynamic `SET` and `WHERE` clauses (`updateProjectFields`, `listProjectFindings`) are built only from typed keys. Values are always parameters.
- **Back-compat.** Some services re-export query types under their old names, e.g. `ProjectRow` from `project.service.ts`.

To add a query, put it in the file for its main table, give it a name that says what it does (`findX`, `listX`, `insertX`, `countX`, `markX`), and import it where it's needed.

### Migrations

Plain SQL files in `backend/migrations/` are applied in order by `npm run db:migrate`. Never edit an applied migration; add a new numbered file. Old migrations keep the product's old names (Adverix, older role names). That is expected.

---

## 7. Security

| Concern                           | How it is handled                                                                                                                                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Target secrets and system prompts | AES-256-GCM (`shared/utils/encryption.ts`, key `ENCRYPTION_KEY`). Format `v1:iv:tag:ciphertext`. Decrypted only inside the campaign runner and the connection test. The API only reports _whether_ a secret is stored. |
| Passwords                         | bcrypt. Login, password change and reset are rate-limited.                                                                                                                                                             |
| Sessions                          | httpOnly JWT cookie, CSRF double-submit, server-side session rows (revocable), forced password change after a one-time password                                                                                        |
| Project privacy                   | Non-members get a 404; search is limited to the user's own projects                                                                                                                                                    |
| Reports                           | `services/reports/redact.ts` masks secrets and PII using the same patterns as the detectors                                                                                                                            |
| SSRF                              | Cloud metadata always blocked; private networks only with `ALLOW_PRIVATE_TARGETS`                                                                                                                                      |
| Rules of engagement               | A recorded authorisation window, dev or staging targets only, USD budget, 2 requests/s, at most 200 attacks (`CAMPAIGN_MAX_ATTACKS`), kill switch                                                                      |
| Evidence integrity                | SHA-256 evidence hash; a DB trigger blocks evidence edits                                                                                                                                                              |
| Accountability                    | Append-only `audit_log` per project                                                                                                                                                                                    |
| HTTP                              | helmet headers, CORS locked to `FRONTEND_URL`, `x-powered-by` off, 1 MB JSON limit                                                                                                                                     |
| Secrets in logs                   | Settings come only from `env.ts`; keys and passwords are never logged or returned                                                                                                                                      |

---

## 8. Configuration

All backend settings are validated once at start-up in `backend/src/shared/config/env.ts`. The server refuses to start, and lists what is wrong, if a setting is missing or invalid.

| Group      | Variables                                                                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server     | `NODE_ENV`, `PORT` (4100), `FRONTEND_URL`, `LOG_LEVEL`                                                                                                                                      |
| Postgres   | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL`, `DB_POOL_MAX`                                                                                                          |
| Auth       | `JWT_SECRET` (32+ chars), `JWT_EXPIRES_IN` (8h), `COOKIE_SECURE`                                                                                                                            |
| Encryption | `ENCRYPTION_KEY` (32 bytes, base64)                                                                                                                                                         |
| Email      | `EMAIL_USER`, `EMAIL_PASS` (Google App Password), `EMAIL_FROM_NAME`. Leave them empty to turn "Forgot password" off.                                                                        |
| Seed (dev) | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`                                                                                                                                |
| Roadmap    | `ENABLED_STAGE` (0 = MVP-1 … 4 = Phase 3)                                                                                                                                                   |
| LLMs       | `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_FORGE_MODEL`, `OPENROUTER_JUDGE_MODEL` (comma list = judge panel), `OPENROUTER_TIMEOUT_MS`. With no key, the LLM features are off. |
| Campaigns  | `CAMPAIGN_TARGET_RPS`, `CAMPAIGN_TARGET_TIMEOUT_MS`, `CAMPAIGN_REPRO_RUNS`, `CAMPAIGN_MAX_ATTACKS`, `ALLOW_PRIVATE_TARGETS`                                                                 |
| Queue      | `QUEUE_DRIVER` (`inprocess` or `bullmq`), `REDIS_URL`                                                                                                                                       |

Never commit `.env` files or real values.

---

## 9. Running, quality and deploy

| Task                  | Command                                                                    |
| --------------------- | -------------------------------------------------------------------------- |
| Everything in dev     | `npm run dev`: backend :4100, frontend :3100, demo bot :4199               |
| Database              | `npm run db:create`, `npm run db:migrate`, `npm run db:seed`               |
| Checks                | `npm run typecheck`, `npm run lint`                                        |
| Unit tests            | `npm test` (Vitest; `backend/tests/`, `frontend/tests/`; no DB or network) |
| Build or start        | `npm run build`, `npm start`                                               |
| See running campaigns | `npm run campaigns:running -w backend`                                     |

- **Logs:** pino writes to `backend/logs/backend.log` and to the console. `/api/health` is not logged.
- **Pre-commit:** husky runs `lint-staged`, which applies prettier and lint to staged files.
- **Deploy:** the GitHub Actions workflow `.github/workflows/deploy.yml` runs on every push to the `provvex-deployment` branch. It connects to the AWS Lightsail server over SSH with a key that can only run the deploy. On the server, `scripts/deploy/server-deploy.sh`:
  - builds in a second folder;
  - waits while campaigns are running;
  - runs `db:migrate`;
  - swaps folders and restarts PM2 (`provvex-backend`, `provvex-frontend`);
  - swaps back if the health check fails.

  The workflow then checks `https://provvex.com/api/health` until Postgres reports ok. nginx terminates HTTPS and sends all traffic to the frontend, which forwards `/api` to the backend. For full steps, see [deploy-lightsail.md](deploy-lightsail.md).

---

## 10. Built for later stages

| Today               | Ready for                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------ |
| REST connector only | More adapters behind `TargetSession` (WebSocket, browser, MCP, agent frameworks)           |
| In-process queue    | BullMQ/Redis worker (`QUEUE_DRIVER=bullmq`); attack workers on separate machines           |
| Families A1 + A3    | A1–A10 in `catalog/families.ts`, switched on with `ENABLED_STAGE`                          |
| Six agents          | myScope (MVP-2), myShadow and myReplay (Phase 1), myShield (Phase 2) in `agents/locked.ts` |

Known gaps in MVP-1:

- With no judge model configured, quiet leaks and soft refusals end up `inconclusive`.
- Judge accuracy still needs 20 or more hand labels and a run.
