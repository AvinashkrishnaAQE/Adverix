# Redeploy prompt for Claude Code

To put new code on the live site (https://provvex.com), open Claude Code in this repo and paste the prompt below. Claude checks the code on your laptop first, then gives you the server commands one block at a time, and tests the site afterwards.

This prompt has no passwords or keys in it. If the server, domain, branch or database ever change, update the matching lines.

For the full first-time setup, see [deploy-lightsail.md](deploy-lightsail.md).

---

```markdown
Deploy the latest Provvex code to production. Guide me step by step in simple words: one command block at a time, what output to expect, and wait for my paste or screenshot before the next step.

## Production setup (already built — do NOT rebuild it)

- Server: AWS Lightsail instance `provexx` (spelled that way), region ap-south-1 (Mumbai), Ubuntu 24.04, 2 GB RAM + 2 GB swap.
- Static IP: 15.252.94.32. Domain: https://provvex.com and https://www.provvex.com (DNS is managed by my architect, A records → static IP).
- HTTPS: Let's Encrypt via certbot (auto-renews). Lightsail firewall: 22, 80, 443 open on IPv4 + IPv6.
- I reach the server through the Lightsail browser SSH terminal ("Connect using SSH"); you cannot SSH in yourself, so give me the commands to paste.
- Code on server: /home/ubuntu/Adverix, cloned with a read-only GitHub deploy key, branch `avi-local-dev`.
- Processes: PM2 `provvex-backend` (backend/, port 4100) and `provvex-frontend` (frontend/, port 3100), fork mode, 1 instance each, auto-start enabled. Never use cluster mode / -i max.
- nginx: /etc/nginx/sites-available/provvex → proxy to 127.0.0.1:3100, 180s timeouts, certbot added the 443 block.
- Settings: server backend/.env (production values: NODE_ENV=production, COOKIE_SECURE=true, ALLOW_PRIVATE_TARGETS=false, FRONTEND_URL=https://provvex.com) and frontend/.env.production (API_URL=http://127.0.0.1:4100).
- Database: SHARED with my laptop — myDiya's dev RDS `mysdet-dev`, database `adverix`. The server's ENCRYPTION_KEY must stay identical to my laptop's. Never run db:seed on the server. Migrations change the live data too.

## What to do

1. On my laptop first (you run these yourself):
   - Check that the code I want live is committed and pushed to `avi-local-dev` (or ask which branch to deploy).
   - Run the typecheck and build locally to catch errors before the server does.
   - List new migration files since the last deploy and tell me in plain words what they change in the shared database. Ask me before going on if any of them deletes or renames data.
   - Compare backend/src/shared/config/env.ts with the variables the server needs. If a new required variable was added, tell me the exact line to add to the server's backend/.env.
2. Tell me to make sure no campaign is running (restarting the backend fails running campaigns).
3. Give me the server commands, one block at a time:
   cd ~/Adverix && git pull
   npm ci
   npm run db:migrate
   npm run build
   pm2 restart provvex-backend provvex-frontend && sleep 5 && pm2 status
4. Verify from my laptop yourself: https://provvex.com returns 200, http redirects to https, and https://provvex.com/api/health shows postgres ok and openrouter configured.
5. If anything fails, read my pasted output, explain the cause in one or two plain sentences, and give the fix. To roll back: `git log --oneline -5` on the server, `git checkout <previous commit>`, rebuild, restart.

Full setup guide for reference: docs/deploy-lightsail.md. Use the graphify rules from CLAUDE.md for any code questions.
```
