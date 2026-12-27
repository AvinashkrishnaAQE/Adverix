# Deploying Provvex on AWS Lightsail

This guide puts the whole Provvex app (website + attack engine + database) on one AWS Lightsail server. It works the same way as running it on a laptop, with no code changes.

Do the steps in order. Copy each command as-is, but replace anything in CAPITALS (like `YOUR_DOMAIN`) with your own value.

**Why Lightsail (and not Vercel, Amplify or Lambda):** an attack run can take 30 minutes or more, and it runs inside the backend process. Serverless platforms switch the app off after a short time, so runs would stop halfway. Lightsail is an always-on server at a fixed monthly price.

**Cost:** about $12/month for the 2 GB plan, plus a small amount for automatic snapshots. Check current prices on the AWS Lightsail pricing page.

**You need:**

- An AWS account
- A domain name (for example `provvex.yourcompany.com`) and access to its DNS settings
- Access to the GitHub repo `AvinashkrishnaAQE/Adverix`
- About 1–2 hours

---

## Part 1: Create the server (in the AWS website)

### Step 1. Create the Lightsail server

1. **AWS Console → Lightsail → Create instance**
2. Region: the one closest to your users
3. Platform: **Linux/Unix**. Blueprint: **OS Only → Ubuntu 24.04 LTS**
4. Plan: **2 GB memory**
5. Name it `provvex` and click **Create instance**

### Step 2. Give it a fixed address

1. Lightsail → **Networking → Create static IP**, and attach it to `provvex`
2. Write the IP down (for example `13.200.10.20`). It's free while attached.

### Step 3. Open the HTTPS door

1. Click your instance → **Networking** tab → **IPv4 Firewall**
2. Keep **SSH (22)** and **HTTP (80)**, and **add HTTPS (443)**
3. Don't open any other ports (especially not 3100 or 4100)

### Step 4. Point your domain to the server

1. In your domain's DNS settings, add an **A record**: name = `provvex` (or `@` for the main domain), value = your static IP
2. It can take 5–30 minutes to start working

---

## Part 2: Prepare the server

### Step 5. Open the server's terminal

In Lightsail, click your instance → **Connect using SSH**. Run all the remaining commands in that window.

### Step 6. Install the basic software

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git nginx postgresql
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

This installs Node 22, nginx (the front door), Postgres (the database) and PM2 (keeps the app running).

### Step 7. Add extra memory (so building doesn't run out of memory)

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## Part 3: Set up the database

### Step 8. Create the database and its user

```bash
openssl rand -hex 24
```

Copy the output: that's the **DB password**. Save it somewhere safe. Then:

```bash
sudo -u postgres psql -c "CREATE USER provvex WITH PASSWORD 'PASTE_DB_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE provvex OWNER provvex;"
```

---

## Part 4: Get the code

### Step 9. Give the server read-only access to GitHub

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Copy the line it prints. On GitHub: repo → **Settings → Deploy keys → Add deploy key**. Paste the line and leave "Allow write access" **unticked**.

### Step 10. Download the code

```bash
cd ~
git clone git@github.com:AvinashkrishnaAQE/Adverix.git
cd Adverix
git checkout main
```

Type `yes` if it asks about GitHub's fingerprint. Replace `main` with another branch name if a different branch should go live.

---

## Part 5: Settings (the env files)

### Step 11. Make the secret keys

```bash
echo "JWT_SECRET:     $(openssl rand -base64 48)"
echo "ENCRYPTION_KEY: $(openssl rand -base64 32)"
```

Save both in a password manager. **If `ENCRYPTION_KEY` is ever lost or changed, the saved target passwords and system prompts become unreadable.** Don't reuse the values from a local `.env`.

### Step 12. Create the backend settings file

```bash
nano ~/Adverix/backend/.env
```

Paste the block below and fill in the CAPITALS. To save and exit: **Ctrl+O**, **Enter**, **Ctrl+X**.

```env
NODE_ENV=production
PORT=4100
FRONTEND_URL=https://YOUR_DOMAIN
LOG_LEVEL=info

DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=provvex
DB_PASSWORD=PASTE_DB_PASSWORD
DB_NAME=provvex
DB_SSL=false
DB_POOL_MAX=5

JWT_SECRET=PASTE_JWT_SECRET
JWT_EXPIRES_IN=8h
COOKIE_SECURE=true
ENCRYPTION_KEY=PASTE_ENCRYPTION_KEY

EMAIL_USER=YOUR_GMAIL_ADDRESS
EMAIL_PASS=YOUR_GOOGLE_APP_PASSWORD
EMAIL_FROM_NAME=Provvex

SEED_ADMIN_EMAIL=YOUR_ADMIN_EMAIL
SEED_ADMIN_PASSWORD=A_STRONG_PASSWORD_12_PLUS_CHARS
SEED_ADMIN_NAME=Provvex Admin

ENABLED_STAGE=0

OPENROUTER_API_KEY=YOUR_OPENROUTER_KEY
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_FORGE_MODEL=SAME_AS_YOUR_LOCAL_ENV
OPENROUTER_JUDGE_MODEL=SAME_AS_YOUR_LOCAL_ENV
OPENROUTER_TIMEOUT_MS=60000

CAMPAIGN_TARGET_RPS=2
CAMPAIGN_TARGET_TIMEOUT_MS=30000
CAMPAIGN_REPRO_RUNS=3
CAMPAIGN_MAX_ATTACKS=200
ALLOW_PRIVATE_TARGETS=false

QUEUE_DRIVER=inprocess
REDIS_URL=
```

What some of these mean:

| Setting                       | Why this value                                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `FRONTEND_URL`                | The exact address people type, with `https://` and no `/` at the end. Also used in password-reset emails.                                                                                        |
| `COOKIE_SECURE=true`          | Sign-in cookies are only sent over HTTPS. Sign-in fails without the padlock (Part 7).                                                                                                            |
| `DB_SSL=false`                | The database is on the same server, so there's no network to encrypt. Use `true` for a database on another machine.                                                                              |
| `ALLOW_PRIVATE_TARGETS=false` | Stops users from aiming attacks at the server's own internal services. It's `true` locally only so the demo bot works.                                                                           |
| `EMAIL_PASS`                  | A Google **App Password** (Google Account → Security → 2-Step Verification → App passwords), not the normal Gmail password. Leave `EMAIL_USER` or `EMAIL_PASS` empty to hide "Forgot password?". |
| `OPENROUTER_API_KEY`          | Without it, replies the built-in checks can't decide are marked "inconclusive".                                                                                                                  |

Cookies use **SameSite=Lax**. It's set in code, not in this file, and is right for this setup: the browser only ever talks to one address, and Next.js forwards `/api` calls to the backend.

### Step 13. Create the frontend settings file

```bash
echo "API_URL=http://127.0.0.1:4100" > ~/Adverix/frontend/.env.production
```

This must exist **before** the build in Step 14, because Next.js fixes it into the build.

---

## Part 6: Build and start

### Step 14. Install, set up the database, and build

```bash
cd ~/Adverix
npm ci
npm run db:migrate
npm run db:seed
npm run build
```

The build takes a few minutes.

### Step 15. Remove the admin password from the settings

The admin account now exists, so the password shouldn't stay in the file:

```bash
nano ~/Adverix/backend/.env
```

Clear the values of `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (leave `=` with nothing after it), then save.

### Step 16. Start the app and keep it running

```bash
pm2 start npm --name provvex-backend  --cwd /home/ubuntu/Adverix/backend  -- start
pm2 start npm --name provvex-frontend --cwd /home/ubuntu/Adverix/frontend -- start
pm2 save
pm2 startup
```

`pm2 startup` prints a command that starts with `sudo env PATH=...`. **Copy that command and run it.** The app then starts again by itself after a reboot.

> Run each `pm2 start` only once and don't add `-i max`. Provvex must run as **one** copy: attack runs and sign-in limits live inside that one process, and a second copy would mark the first one's running campaigns as failed.

Check that both show **online**:

```bash
pm2 status
```

---

## Part 7: The front door and the padlock (HTTPS)

### Step 17. Set up nginx

```bash
sudo nano /etc/nginx/sites-available/provvex
```

Paste this, replacing `YOUR_DOMAIN`:

```nginx
server {
    listen 80;
    server_name YOUR_DOMAIN;
    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
        proxy_send_timeout 180s;
    }
}
```

The 180-second timeouts matter. Connection tests and long campaign checks can take up to 2 minutes, and nginx's default of 60 seconds would cut them off.

Turn it on:

```bash
sudo ln -s /etc/nginx/sites-available/provvex /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

### Step 18. Add the free padlock

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d YOUR_DOMAIN
```

Enter an email and agree to the terms. If asked, choose **redirect** (always use HTTPS). The certificate renews itself automatically.

### Step 19. Open the site

Go to `https://YOUR_DOMAIN` and sign in with the admin account.

---

## Part 8: Safety and housekeeping (do these once)

### Step 20. Stop log files from growing forever

```bash
pm2 install pm2-logrotate
sudo tee /etc/logrotate.d/provvex > /dev/null <<'EOF'
/home/ubuntu/Adverix/backend/logs/*.log {
    weekly
    rotate 8
    compress
    missingok
    notifempty
    copytruncate
}
EOF
```

### Step 21. Turn on daily backups

Lightsail → your instance → **Snapshots → Automatic snapshots → Enable**.

### Step 22. Check that sign-in protection sees real visitors

After signing in once:

```bash
sudo -u postgres psql provvex -c "SELECT ip FROM sessions ORDER BY expires_at DESC LIMIT 1;"
```

It should show **your own internet IP**. If it shows `127.0.0.1`, the sign-in rate limit is treating all users as one person. Check the `X-Forwarded-For` line in Step 17, and the `trust proxy` setting in `backend/src/app.ts`.

---

## Updating the app later

```bash
cd ~/Adverix
git pull
npm ci
npm run db:migrate
npm run build
pm2 restart provvex-backend provvex-frontend
```

Restarting stops any attack run that is in progress (it's marked as failed), so update when no campaign is running.

## Troubleshooting

| Problem                                          | What to run or check                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Site doesn't open                                | `pm2 status`: both should be "online". Then `sudo systemctl status nginx`.                   |
| See the error messages                           | `pm2 logs provvex-backend --lines 100`                                                       |
| Backend says "Invalid backend configuration"     | A value in `backend/.env` is wrong. The message names which one.                             |
| Signed in, then immediately signed out           | You're not on `https://`, or `FRONTEND_URL` doesn't exactly match the address in the browser |
| "Forgot password" email doesn't arrive           | Check `EMAIL_USER` and `EMAIL_PASS` (it must be a Google App Password)                       |
| Connection test times out after about 60 seconds | The `proxy_read_timeout` lines are missing from the nginx config (Step 17)                   |
| Build stops with "out of memory"                 | The swap file from Step 7 is missing: `free -h` should show 2 GB of swap                     |
