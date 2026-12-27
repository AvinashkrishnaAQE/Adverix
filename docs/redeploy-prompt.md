# Deploying Provvex to production

## The normal way: automatic

Deploys run by themselves. To put new code on https://provvex.com:

1. Work on `avi-local-dev` as usual. Nothing goes live from this branch.
2. Merge or push your changes into **`provvex-deployment`**.
3. GitHub Actions ("Deploy to production") updates the site in about 8–12 minutes. Watch it at https://github.com/AvinashkrishnaAQE/Adverix/actions
   - 🟢 green check: the new version is live.
   - 🔴 red X: the live site was not changed, or it was switched back to the previous version. Paste the prompt below to Claude with a screenshot of the failed step.

What the automatic deploy does (`scripts/deploy/server-deploy.sh` on the server):

- Builds the new version in `~/Adverix-next`, beside the live one. The site keeps running.
- Waits while a campaign is running (checks every minute, up to 60 minutes), so no campaign is cut off.
- Applies database migrations, swaps the folders, restarts. The site is down for a few seconds.
- Checks the site. If the new version is unhealthy, it switches back to the previous one by itself.

You can also start a deploy by hand: Actions → "Deploy to production" → **Run workflow**.

> **Check database changes before merging.** Migrations apply automatically, and the production database is shared with your laptop, so a migration changes both. A rollback does not undo a migration.

## Getting Claude's help

Open Claude Code in this repo and paste the prompt below. It works before a deploy (checks), during one (watching), and when one fails (fixing, or a manual deploy as a fallback). The prompt has no passwords or keys in it.

For the first-time server setup, see [deploy-lightsail.md](deploy-lightsail.md).

---

```markdown
Help me deploy Provvex to production. Explain in simple words, one step or command block at a time, say what output to expect, and wait for my paste or screenshot before the next step.

## Production setup (already built — do NOT rebuild it)

- Server: AWS Lightsail instance `provexx` (spelled that way), ap-south-1 (Mumbai), Ubuntu 24.04, 2 GB RAM + 2 GB swap. Static IP 15.252.94.32. Firewall: 22, 80, 443 open on IPv4 + IPv6.
- Domain: https://provvex.com and https://www.provvex.com (my architect manages DNS). HTTPS: Let's Encrypt via certbot, renews by itself.
- I reach the server through the Lightsail browser SSH terminal; you cannot SSH in yourself, so give me commands to paste. This shell has no GitHub login, so I push from VS Code.
- Processes: PM2 `provvex-backend` (port 4100) and `provvex-frontend` (port 3100), fork mode, 1 instance each, auto-start on. nginx: /etc/nginx/sites-available/provvex → 127.0.0.1:3100, 180s timeouts.
- Database: SHARED with my laptop — myDiya's dev RDS `mysdet-dev`, database `adverix`. The server's ENCRYPTION_KEY must equal my laptop's. Never run db:seed on the server. Migrations change the live data too.
- Settings: server ~/Adverix/backend/.env and ~/Adverix/frontend/.env.production (not in git; deploys copy them forward). backend/env.prod on my laptop is a git-ignored reference copy only.

## Automatic deploy (the normal path)

- Pushing to branch `provvex-deployment` runs .github/workflows/deploy.yml. It SSHes in as ubuntu with repo secrets PROVVEX_DEPLOY_SSH_KEY and PROVVEX_SSH_KNOWN_HOSTS. That key has a forced command, ~/bin/provvex-deploy, which runs the branch's scripts/deploy/server-deploy.sh.
- The script builds in ~/Adverix-next, waits up to 60 minutes while campaigns run, runs db:migrate, swaps ~/Adverix and ~/Adverix-next, restarts PM2, health-checks, and swaps back on failure. Then the workflow checks https://provvex.com/api/health.

## What to do

1. Before a deploy (you run these on my laptop):
   - Show what will go live: the commits on avi-local-dev that are not yet on provvex-deployment.
   - Run the typecheck and build locally.
   - List new migration files and say in plain words what they change in the shared database. Ask me before going on if any of them deletes or renames data.
   - Compare backend/src/shared/config/env.ts with what the server needs. If a new required variable was added, give me the exact line for the server's backend/.env (and for backend/env.prod) BEFORE I push, or the new version will fail its health check.
   - Then tell me exactly how to merge into provvex-deployment and push from VS Code.
2. During a deploy: tell me what to look for in the Actions log, and when it is done, check from my laptop that https://provvex.com returns 200, http redirects to https, and /api/health shows postgres ok and openrouter configured.
3. If a deploy fails: read my screenshot of the failed step, explain the cause in one or two plain sentences, and fix it. Common causes: a build error (fix the code and push again), "Still N campaign(s) running" (re-run later from Actions), the health check failed and it rolled back (look at `pm2 logs provvex-backend --lines 100` on the server), or "Permission denied" / "Host key verification failed" (the GitHub secrets or ~/.ssh/authorized_keys on the server changed).
4. Manual fallback, only if the automatic deploy itself is broken: give me these server commands one block at a time, after I confirm no campaign is running:
   cd ~/Adverix && git fetch origin provvex-deployment && git checkout provvex-deployment && git reset --hard origin/provvex-deployment
   npm ci
   npm run db:migrate
   npm run build
   pm2 restart provvex-backend provvex-frontend && sleep 5 && pm2 status
   To roll back by hand: `git log --oneline -5` on the server, `git checkout <previous commit>`, rebuild, restart.

Full setup guide: docs/deploy-lightsail.md. Use the graphify rules from CLAUDE.md for any code questions.
```
