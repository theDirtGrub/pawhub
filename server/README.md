# PawHub server

A small home server for the PawHub app. It keeps a copy of your pets' records and
**only the photos and documents you add in PawHub**, not your whole camera roll.
Your phone keeps working offline and catches up when it can reach the server again.

Each household runs its own server. Nothing is shared between servers and
nothing goes to the cloud.

- One small container that uses very little memory. A Raspberry Pi 4, NAS or old laptop is plenty.
- Everything it stores is in one folder, `./data`.
- Optional: a second container (Tailscale) so your phone reaches the server away from home too.

## Set it up (5 minutes)

You need Docker with Compose (Docker Desktop, or Docker Engine on Linux).

1. Get this `server` folder onto the computer that will run it. Either:
   - unzip `pawhub-server.zip` from the shared PawHub folder, or
   - `git clone https://github.com/theDirtGrub/pawhub.git` and `cd pawhub/server`
2. In that folder, run:

   ```bash
   ./setup.sh
   ```

   It asks for the address your phone will use. The suggestion is usually
   right, for example `http://192.168.1.20:8787`. Then it builds and starts the server, and
   shows a **pairing code and a QR code**.
3. On your phone, in PawHub: **settings → home server**. Then either:
   - scan the QR code with the phone camera, tap the link, then tap **open in pawhub**, or
   - type the address and the 8-character code, and tap **pair this phone**.

The code works once, for 15 minutes. For another phone, or if it ran out:

```bash
./setup.sh pair
```

### Without the script (Windows, NAS web UIs, Portainer)

1. Copy `.env.example` to `.env` and set `PUBLIC_URL` to `http://<this computer's IP>:8787`.
2. `docker compose up -d --build`
3. `docker compose logs pawhub` shows the pairing code and QR code.
   For a new one: `docker compose exec pawhub pawhub-cli pair`.

The phone has to be on the same Wi-Fi as the server for this. To sync from
anywhere, add Tailscale (below).

## Add Tailscale later (reach it from anywhere)

Tailscale gives your server a private address that only your own devices can
reach. Nothing gets opened up to the internet. You can add it any time; your data stays where it is.

1. Make a free account at [tailscale.com](https://tailscale.com) and install
   Tailscale on your phone.
2. In the [admin console](https://login.tailscale.com/admin):
   - **DNS**: turn on **MagicDNS** and **HTTPS Certificates**.
   - **Settings → Keys → Generate auth key** (not reusable, not ephemeral). Copy it.
3. Edit `.env`:

   ```ini
   COMPOSE_PROFILES=tailscale
   TS_AUTHKEY=tskey-auth-...
   PUBLIC_URL=https://pawhub.<your-tailnet>.ts.net
   ```

   Your tailnet name is under DNS in the admin console.
4. `docker compose up -d`. The server shows up in your Tailscale machines list as `pawhub`.
5. On the phone, with Tailscale connected: **settings → home server → disconnect**, then
   pair again with the new address (`./setup.sh pair` for a code).

Once it's running, the auth key isn't needed anymore. `./tailscale/state` keeps
the server signed in. Keep that folder private, like a key.

### Optional: lock it down

- **Tailscale only:** set `PAWHUB_BIND=127.0.0.1` in `.env` to hide the server from your home network.
- **Only your phone can reach it:** in the Tailscale admin console, give the server and phone
  their own tags, and allow just that one connection.
  1. **Access controls**: add the policy below (merge it with any rules you already have).
  2. When you make the auth key, tag it `tag:pawhub`, or set `TS_EXTRA_ARGS=--advertise-tags=tag:pawhub` in `.env`.
  3. **Machines**: give your phone the tag `tag:pawhub-client`.

  ```json
  {
    "tagOwners": {
      "tag:pawhub": ["autogroup:admin"],
      "tag:pawhub-client": ["autogroup:admin"]
    },
    "grants": [
      { "src": ["tag:pawhub-client"], "dst": ["tag:pawhub"], "ip": ["tcp:443"] }
    ]
  }
  ```

  The server can then only answer your phone. It can't start a connection to any of your devices.

## Everyday commands

Run these in the `server` folder:

| what                        | command |
|-----------------------------|---------|
| new pairing code            | `./setup.sh pair` |
| list paired phones          | `docker compose exec pawhub pawhub-cli devices` |
| unpair a lost phone         | `docker compose exec pawhub pawhub-cli revoke <id>` |
| make a backup               | `docker compose exec pawhub pawhub-cli backup` (goes to `data/backups/`) |
| see the logs                | `docker compose logs -f pawhub` |
| update to a new version     | replace the folder's files (keep `.env`, `data/`, `tailscale/`), then `docker compose up -d --build` |
| stop                        | `docker compose down` (your data stays) |

## Backups

Everything is in `./data`: the database (`pawhub.db`) and your files (`files/`).
Copying that folder while the server is stopped is a complete backup. While it's
running, use `pawhub-cli backup`, which makes a safe copy into `data/backups/`.

To restore, stop the server, put `pawhub.db` back in `data/`, unpack
`files.tar.gz` into `data/`, and start it again.

## What it stores, and where it's safe to share

- The records your app sends (pets, training, toys, vet records, appointments) and
  the photos and documents you add in PawHub.
- A hash of each phone's access token, never the token itself.
- Unused files are cleaned up automatically a week after nothing refers to them.

These files are fine to publish: they hold no passwords or keys. Your own `.env`,
`data/` and `tailscale/state/` must stay private. `.gitignore` keeps them out of git.

## Settings (`.env`)

| setting | default | meaning |
|---|---|---|
| `PUBLIC_URL` | (empty) | address the phone uses; needed for the QR code |
| `PAWHUB_PORT` | `8787` | port on this computer |
| `PAWHUB_BIND` | `0.0.0.0` | `127.0.0.1` = not reachable from your network, only Tailscale |
| `PUID` / `PGID` | `1000` | owner of `./data` on this computer |
| `TZ` | `UTC` | time zone for log times |
| `MAX_UPLOAD_MB` | `100` | largest upload |
| `COMPOSE_PROFILES` | (off) | `tailscale` starts the Tailscale container |
| `TS_AUTHKEY` | (empty) | Tailscale auth key, only needed the first time |
| `TS_HOSTNAME` | `pawhub` | name on your tailnet |
| `TS_EXTRA_ARGS` | (empty) | extra `tailscale up` flags, e.g. `--advertise-tags=tag:pawhub` |

## For developers

Node 24+, TypeScript run directly by Node (no build step), SQLite through `node:sqlite`,
`sharp` for thumbnails. The routes are in `src/app.ts`; the app's side of the same API is `src/lib/api.ts` and `src/lib/sync.tsx`.

```bash
npm install
DATA_DIR=./data PUBLIC_URL=http://localhost:8787 npm start
npm test           # integration tests
npm run typecheck
```
