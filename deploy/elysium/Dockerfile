# Elysium CLI Router — container image
# Builds the fork from source and runs the server on SERVER_PORT (default 3012).
#
# Build context is the repo root:
#   docker build -f deploy/elysium/Dockerfile -t elysium-cli:latest .
FROM node:22-bookworm-slim

# Native module build deps (node-pty, better-sqlite3, bcrypt) + ripgrep/git for the agents
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential python3 git ripgrep ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install deps first for layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build (vite client -> dist/, tsc server -> dist-server/)
COPY . .
RUN npm run build

ENV NODE_ENV=production \
    SERVER_PORT=3012 \
    HOST=0.0.0.0 \
    OLLAMA_BASE_URL=http://192.168.1.115:11435

EXPOSE 3012

# Runs the compiled server (dist-server/server/index.js) via the start script's server step
CMD ["node", "dist-server/server/index.js"]
