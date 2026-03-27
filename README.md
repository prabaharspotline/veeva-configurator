# Veeva Configuration Advisor

A Next.js app that turns a configuration requirement into best-practice guidance, step-by-step setup, and MDL/VQL scripts. It uses retrieval-augmented generation (RAG) over Veeva documentation.

## What is included
- UI for capturing requirements and displaying recommendations, steps, and scripts.
- API route that retrieves Veeva docs and calls an LLM.
- Document ingestion script to crawl Veeva documentation.

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Create an environment file:
   ```bash
   cp .env.example .env.local
   ```
3. Populate `GEMINI_API_KEY` (and optionally `GEMINI_BASE_URL`, `GEMINI_MODEL`, `GEMINI_EMBED_MODEL`).

## Ingest Veeva documentation
The ingest script crawls `veevavault.help` and the MDL/VQL documentation to create `data/veeva-docs.jsonl` and load vectors into Qdrant.

```bash
npm run ingest
```

Adjust `INGEST_MAX_PAGES` to control crawl depth. Ensure you comply with Veeva documentation usage policies.

## Qdrant setup
Run Qdrant locally (or point to your hosted instance) and update `.env.local`:

```bash
docker run -p 6333:6333 qdrant/qdrant
```

Environment variables:
- `QDRANT_URL` (default `http://localhost:6333`)
- `QDRANT_API_KEY` (optional for local)
- `QDRANT_COLLECTION` (default `veeva_docs`)

## Run the app
```bash
npm run dev
```

Open `http://localhost:3000`.

## Notes
- `data/veeva-docs.jsonl` ships with placeholders. Run the ingest script for real content.
- The retrieval layer uses a simple keyword overlap. Replace with embeddings/vector store as needed.
>>>>>>> c393166 (Initial Commit)
