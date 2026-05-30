# Deploying Elysium CLI Router (container `elysiumCLI`, port 3012, Tailscale `egcli.elysiumtech.co.th`)

This directory deploys the fork as a QNAP Container Station (Docker) service named
**`elysiumCLI`** on host port **3012**, fronted by a Tailscale sidecar that publishes
**https://egcli.elysiumtech.co.th**.

## Files
- `Dockerfile` — builds the fork from source (compiles native modules; runs `npm run build`).
- `docker-compose.yml` — the `elysiumCLI` app container + a `tailscale` sidecar.
- `tailscale-serve.json` — Tailscale `serve` config: HTTPS 443 → `127.0.0.1:3012`.
- `.env.example` — secrets/config template.

## One-time setup
```bash
# from the repo root (build context must see the source)
cp docker/elysium/.env.example docker/elysium/.env
# edit docker/elysium/.env:
#   JWT_SECRET   = openssl rand -hex 32
#   TS_AUTHKEY   = a Tailscale auth key for tailnet elysiumtech.co.th
#   EG_BOOTSTRAP_USER (optional) for zero-login, e.g. admin:somepassword
#   OLLAMA_BASE_URL stays http://192.168.1.115:11435 (NUC primary — never the QNAP fallback)

docker compose -f docker/elysium/docker-compose.yml --env-file docker/elysium/.env up -d --build
```

## Verify
```bash
curl -s http://<qnap-host>:3012/health            # {"status":"ok",...}
# then browse https://egcli.elysiumtech.co.th once the tailscale node is up
docker logs elysiumCLI-ts                          # confirm "egcli" serving 443
```

## Notes
- **Port 3012** was chosen because it is free on the QNAP host. Change `SERVER_PORT`
  and the `ports:`/serve mapping together if you ever move it.
- **Tailscale hostname** is `egcli`; with the tailnet domain `elysiumtech.co.th` that
  resolves to `egcli.elysiumtech.co.th`. The sidecar uses `network_mode: service:elysium-cli`
  so `tailscale serve` reaches the app at `127.0.0.1:3012`. To expose it to the public
  internet (not just the tailnet) switch the serve config to Funnel and set
  `AllowFunnel` true (requires Funnel enabled in the tailnet ACLs).
- **Ollama**: the app talks to the LAN llm-router → NUC RTX 5080. It health-gates on
  `activeName=="primary"` and refuses the QNAP CPU fallback, per Elysium policy.
- **Persistence**: the SQLite auth/session DB lives in the `elysium-data` volume;
  `/workspace` is bind-mounted for project files. SQLite must not live on a CIFS/SMB
  mount — keep `elysium-data` on a local docker volume.
