#!/usr/bin/env bash
set -e

QDRANT_CONTAINER="veeva-qdrant"
QDRANT_PORT=6333

# Load env vars from .env.local so we can read provider settings
if [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  source <(grep -v '^\s*#' .env.local | grep -v '^\s*$')
  set +a
fi

LLM_PROVIDER="${LLM_PROVIDER:-gemini}"
EMBED_PROVIDER="${EMBED_PROVIDER:-gemini}"
OLLAMA_BASE_URL="${OLLAMA_BASE_URL:-http://localhost:11434}"

# ── 1. Ensure Docker is running ───────────────────────────────────────────────
if ! docker info &>/dev/null; then
  echo "Docker is not running. Starting Docker Desktop..."
  open -a Docker
  echo -n "Waiting for Docker to be ready"
  until docker info &>/dev/null; do
    sleep 2
    echo -n "."
  done
  echo " ready."
fi

# ── 2. Start Qdrant ───────────────────────────────────────────────────────────
if docker ps --format '{{.Names}}' | grep -q "^${QDRANT_CONTAINER}$"; then
  echo "Qdrant already running (${QDRANT_CONTAINER})."
elif docker ps -a --format '{{.Names}}' | grep -q "^${QDRANT_CONTAINER}$"; then
  echo "Restarting existing Qdrant container..."
  docker start "${QDRANT_CONTAINER}"
else
  echo "Starting new Qdrant container..."
  docker run -d \
    --name "${QDRANT_CONTAINER}" \
    -p "${QDRANT_PORT}:6333" \
    qdrant/qdrant
fi

echo -n "Waiting for Qdrant on port ${QDRANT_PORT}"
until curl -sf "http://localhost:${QDRANT_PORT}/healthz" &>/dev/null; do
  sleep 1
  echo -n "."
done
echo " ready."

# ── 3. Start Ollama (if either provider is set to ollama) ─────────────────────
if [[ "${LLM_PROVIDER}" == "ollama" || "${EMBED_PROVIDER}" == "ollama" ]]; then
  if ! command -v ollama &>/dev/null; then
    echo "ERROR: Ollama is not installed. Install from https://ollama.com and re-run."
    exit 1
  fi

  if curl -sf "${OLLAMA_BASE_URL}/api/tags" &>/dev/null; then
    echo "Ollama already running at ${OLLAMA_BASE_URL}."
  else
    echo "Starting Ollama server..."
    ollama serve &>/tmp/ollama.log &
    echo -n "Waiting for Ollama"
    until curl -sf "${OLLAMA_BASE_URL}/api/tags" &>/dev/null; do
      sleep 1
      echo -n "."
    done
    echo " ready."
  fi

  # Pull required models if missing
  OLLAMA_MODEL="${OLLAMA_MODEL:-llama3}"
  OLLAMA_EMBED_MODEL="${OLLAMA_EMBED_MODEL:-nomic-embed-text}"

  if [[ "${LLM_PROVIDER}" == "ollama" ]]; then
    if ! ollama list | grep -q "^${OLLAMA_MODEL}"; then
      echo "Pulling Ollama model: ${OLLAMA_MODEL}..."
      ollama pull "${OLLAMA_MODEL}"
    else
      echo "Ollama model '${OLLAMA_MODEL}' already available."
    fi
  fi

  if [[ "${EMBED_PROVIDER}" == "ollama" ]]; then
    if ! ollama list | grep -q "^${OLLAMA_EMBED_MODEL}"; then
      echo "Pulling Ollama embed model: ${OLLAMA_EMBED_MODEL}..."
      ollama pull "${OLLAMA_EMBED_MODEL}"
    else
      echo "Ollama embed model '${OLLAMA_EMBED_MODEL}' already available."
    fi
  fi
fi

# ── 4. Start the Next.js dev server ──────────────────────────────────────────
echo ""
echo "LLM provider  : ${LLM_PROVIDER}"
echo "Embed provider: ${EMBED_PROVIDER}"
echo ""
echo "Starting Next.js dev server..."
npm run dev
