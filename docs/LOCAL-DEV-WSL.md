# Run Advocase locally — WSL + Docker + VS Code

Plain steps for a new developer. About 15 minutes first time (mostly
the first Docker build). No Node/Yarn/PHP needed on your machine —
extensions compile inside Docker.

You get: Advocase (SuiteCRM 8.10.4) at http://localhost:8181,
with its own MariaDB + Redis in Docker. Nothing touches production.

## 1. Install (once)

- **WSL2 + Ubuntu**: in PowerShell (admin): `wsl --install -d Ubuntu`,
  reboot, open Ubuntu, set a username/password.
- **Docker Desktop** (Windows): install, then Settings → Resources →
  WSL integration → enable **Ubuntu**. Start Docker Desktop.
- **VS Code** (Windows): install, add the **WSL** extension
  (Microsoft). Optional: Docker extension.

Check in Ubuntu terminal:

```bash
docker --version && docker compose version && git --version
```

## 2. Clone (inside WSL, not /mnt/c)

Keep the code in your Linux home — much faster than `C:\`.

```bash
mkdir -p ~/git && cd ~/git
git clone https://github.com/gil0109/SDPR_Case_Management_SuiteCRM.git
cd SDPR_Case_Management_SuiteCRM
git checkout update_suitecrm-image_8.10.4
code .
```

`code .` opens VS Code attached to WSL (bottom-left shows `WSL: Ubuntu`).
Use VS Code's terminal (Terminal → New Terminal) for all commands below —
it is already inside WSL in the repo folder.

> No access to that fork? Use the repo URL your team gives you; the
> rest is identical.

## 3. Create your local settings file

```bash
cd docker/suitecrm-image
cat > .env <<'EOF'
LOCAL_HTTP_PORT=8181
LOCAL_DB_PASSWORD=local-dev-db-password
LOCAL_DB_ROOT_PASSWORD=local-dev-root-password
LOCAL_ADMIN_PASSWORD=admin
LOCAL_APP_SECRET=local-dev-only-change-me-0123456789
AUTH_TYPE=native
EOF
```

These are throwaway local-only values. `.env` is gitignored — never
commit it, never put production secrets in it. Local login will be
user `admin`, password = `LOCAL_ADMIN_PASSWORD` above.
(SAML/IDIR is only for deployed environments; local uses native login.)

**`AUTH_TYPE=native` is required locally.** If `AUTH_TYPE=saml`
reaches the container (copied `.env`, or exported in your shell —
shell variables override `.env` in Compose), the site returns
**500** (`idp_entityId_not_found...`) because there is no local IdP.
Check before first start:

```bash
grep '^AUTH_TYPE=' .env        # must print: AUTH_TYPE=native
unset AUTH_TYPE                # clear any shell override
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase config | grep AUTH_TYPE
# must print: AUTH_TYPE: native
```

## 4. Build (first time, in order)

Three layers, each builds on the one below. First build downloads
SuiteCRM + dependencies — a few minutes. Later builds are cached.

```bash
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile base build
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile bcgov build
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase build
```

Note the space: `--env-file .env` (not `--env-file.env`).

## 5. Run

```bash
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase up -d
sleep 20; curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8181/
```

Expect `200` or `302`. First start installs SuiteCRM and runs Quick
Repair — if you get `000`, wait a minute and retry the curl; check
progress with `docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase logs -f suitecrm-advocase` (Ctrl+C to stop watching).

Open **http://localhost:8181** in your Windows browser.
Log in: `admin` / your `LOCAL_ADMIN_PASSWORD`.

Fresh install has stock menus. To seed the Advocase nav/dashboard
like production, see `docs/NAV-SEED.md` and `docs/DASHLET-SEED.md`
(dry-run first; never `--force` against production data).

## 6. Day to day

```bash
# Stop (data kept)
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase down

# Start again
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase up -d

# After changing extension/theme/custom code: rebuild that layer, restart
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase build suitecrm-advocase
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase up -d
```

Then hard-reload the browser (Ctrl+Shift+R).

Other layers (same port — stop one before starting another):
`--profile bcgov` = BC Gov theme only, `--profile base` = stock
SuiteCRM. Build order is always base → bcgov → advocase.

**Start completely fresh** (deletes local database + uploads):

```bash
docker compose --env-file .env -f compose.local.yaml -p suitecrm-8104 --profile advocase down -v
```

## Troubleshooting

- **`unknown flag: --env-file.env`** — missing space: `--env-file .env`.
- **500, log says `idp_entityId_not_found` / SAML** — the OneLogin
  SAML bundle validates its IdP settings on requests even with
  `AUTH_TYPE=native`; stock SuiteCRM ships dummy IdP values for
  this. `compose.local.yaml` defaults the four `SAML_IDP_*` values
  to those dummies — do not blank them in `.env`. Also check
  `AUTH_TYPE=native` (step 3), then recreate:
  `... --profile advocase up -d --force-recreate`.
- **`Access denied for user 'suitecrm'` on install** — you reused an
  existing Compose project/volume (e.g. `-p suitecrm-8104` from another
  clone) with a different `LOCAL_DB_PASSWORD` than that volume was
  created with. Either use the original password, or use a different
  project name (`-p suitecrm-temp`) for a separate fresh stack.
  Do **not** `down -v` the old project unless you mean to delete its
  local database.
- **Port 8181 already allocated** — another layer/container is running:
  `... --profile advocase down --remove-orphans`, or change
  `LOCAL_HTTP_PORT` in `.env`.
- **First start exits, `getaddrinfo for mariadb failed`** — DNS race;
  just run the `up -d` command again (add `--force-recreate` if needed).
- **Logged out switching OLD/NEW** — same browser, cookie clash.
  Use an InPrivate/Incognito window for one of them.
- **Theme not applied / stale screen** — hard reload; if still stale,
  rebuild the layer (step 6). Extension CSS/JS is baked into the image.
- **VS Code terminal is PowerShell** — you opened the Windows folder.
  Reopen from WSL: in Ubuntu, `cd ~/git/SDPR_Case_Management_SuiteCRM && code .`
- **Slow builds / file watching** — repo must live in `~/git`, not
  `/mnt/c/...`.

## Where things are

- `extensions/bcgovTheme/` — BC Gov theme; `extensions/advocaseExt/` — Advocase config
- `docker/suitecrm-image/compose.local.yaml` — local stack (app + MariaDB 11.8 + Redis)
- `docs/ARCHITECTURE.md` — layers; `docs/CHANGES-FROM-BASE.md` — every change from stock SuiteCRM, in plain language
