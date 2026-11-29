# ScratchVoice: runs the app on port 3000 with one command (docker compose up --build).
# No secret keys are needed to start. AI parsing is optional (see .env.example).
FROM node:22-slim

WORKDIR /app

# bun is used only to install packages, because the repo ships a bun.lock file.
RUN npm install -g bun

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile || bun install

COPY . .

# Offline voice needs a speech runtime file (.wasm) that the original host served from its own
# asset path. Copy it from the installed package so it also works locally and in Docker.
# If the file is not found, the build continues and offline voice stays unavailable.
RUN F="$(find node_modules -name 'ort-wasm-simd-threaded.jsep.wasm' -path '*onnxruntime-web*' | head -1)"; \
    if [ -n "$F" ]; then \
      mkdir -p public/__l5e/assets-v1/4d9249ab-b3de-44bd-bf7e-42ca7f39fd77 && \
      cp "$F" public/__l5e/assets-v1/4d9249ab-b3de-44bd-bf7e-42ca7f39fd77/ort-wasm-simd-threaded.jsep.wasm; \
    else echo "speech runtime file not found; offline voice will be unavailable"; fi

ENV HOST=0.0.0.0
ENV PORT=3000
EXPOSE 3000

# The dev server is used because the production build targets a serverless host, not a Node server.
CMD ["npx", "vite", "dev", "--host", "0.0.0.0", "--port", "3000"]
