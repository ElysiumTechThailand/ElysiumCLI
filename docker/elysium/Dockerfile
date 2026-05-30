# Elysium CLI Router — container image for QNAP Container Station / Docker.
# Builds the fork from source so native modules (node-pty, better-sqlite3, bcrypt)
# are compiled for the runtime platform. Display name "Elysium CLI Router".
#
# Build context = the repo root:
#   docker build -f docker/elysium/Dockerfile -t elysium-cli:latest .
FROM node:22-bookworm-slim

# Native-module build toolchain (node-pty, better-sqlite3, bcrypt) + runtime tools.
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential python3 python3-setuptools \
      git ripgrep sqlite3 ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies first for better layer caching.
COPY package.json package-lock.json ./
RUN npm ci

# Copy the rest of the source and build client (vite -> dist/) + server (tsc -> dist-server/).
COPY . .
RUN npm run build

# Runtime defaults. Override at deploy time via env / compose.
#  - SERVER_PORT 3012 is the Elysium CLI Router port (kept free on the QNAP host).
#  - OLLAMA_BASE_URL points at the Elysium LAN llm-router -> NUC RTX 5080 PRIMARY.
#    NEVER set this to the QNAP CPU fallback (127.0.0.1:11436).
ENV NODE_ENV=production \
    SERVER_PORT=3012 \
    HOST=0.0.0.0 \
    OLLAMA_BASE_URL=http://192.168.1.115:11435

EXPOSE 3012

# Start the compiled server directly (equivalent to `elysiumcli start`).
CMD ["node", "dist-server/server/index.js"]
