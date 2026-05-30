# Deploying Elysium CLI Router (container `elysiumCLI`, port 3012, Tailscale)

This bundle runs the fork as a QNAP/Container-Station container named **`elysiumCLI`**
on **port 3012**, published over Tailscale at **https://egcli.elysiumtech.co.th**.

## Quick start (QNAP / any Docker host)

```bash
cd deploy/elysium
cp .env.example .env
# edit .env: set TS_AUTHKEY (from the Tailscale admin), and NUC_TOKEN if you want auto-wake
docker compose up -d --build
```

- LAN:       http://<qnap-ip>:3012
- Tailnet:   https://egcli.elysiumtech.co.th  (HTTPS terminated by Tailscale Serve)

First visit creates the single admin account (normal login mode).

## How it works

- **`elysiumCLI`** — built from `deploy/elysium/Dockerfile` (vite client → `dist/`,
  tsc server → `dist-server/`), runs `node dist-server/server/index.js`, listens on
  `SERVER_PORT=3012`.
- **`elysiumCLI-ts`** — a `tailscale/tailscale` sidecar sharing the app's network
  namespace (`network_mode: service:elysiumCLI`). It runs Tailscale Serve using
  `tailscale-serve.json`, proxying `https://egcli…:443 → http://127.0.0.1:3012`.
  The machine joins the tailnet as hostname **`egcli`**.

## Ollama / NUC

Defaults to the Elysium LAN llm-router `http://192.168.1.115:11435` (NUC RTX 5080
**primary**). The engine health-gates on `activeName === "primary"` and **never**
falls back to the QNAP CPU backend. With `OLLAMA_AUTO_WAKE=1` + a valid `NUC_TOKEN`,
the first Ollama chat sends a Wake-on-LAN packet and waits for the NUC to boot.

## Notes

- Persisted data (`auth.db`, sessions) lives in the `elysium-data` volume.
- Edit the `/share/Projects:/workspace` mount in `docker-compose.yml` to expose the
  folders you want the agents to work on.
- If `egcli.elysiumtech.co.th` doesn't resolve, confirm the tailnet uses that domain
  (MagicDNS / HTTPS certs enabled) or use the `egcli.<tailnet>.ts.net` name Serve prints.
