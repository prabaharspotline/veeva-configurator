# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start development server at http://localhost:3000
npm run build      # Production build
npm run start      # Run production build
npm run lint       # ESLint
npm run ingest     # Crawl Veeva docs and populate Qdrant vector DB
```

## Environment Setup

Copy `.env.example` to `.env.local` and fill in:
- `GEMINI_API_KEY` — required for LLM and embeddings
- `QDRANT_URL` — defaults to `http://localhost:6333` (run via `docker run -p 6333:6333 qdrant/qdrant`)
- `GEMINI_MODEL`, `GEMINI_EMBED_MODEL`, `QDRANT_COLLECTION`, `INGEST_MAX_PAGES` — optional overrides

## Architecture

This is a RAG (Retrieval-Augmented Generation) app that generates Veeva Vault configuration guidance from user requirements.

**Request flow for `/api/advise`:**
1. User submits a requirement (min 12 words) from `app/page.tsx`
2. `lib/embeddings.ts` embeds the requirement via Gemini `text-embedding-004`
3. `lib/retrieval.ts` queries Qdrant for top-6 relevant docs; falls back to reading `data/veeva-docs.jsonl` locally if Qdrant is unavailable
4. `lib/prompt.ts` constructs a RAG prompt combining requirement + retrieved docs
5. `lib/llm.ts` calls Gemini (default: `gemini-1.5-flash`, temperature 0.2) with forced JSON output
6. Returns structured `AdviceResult` (see `lib/types.ts`)

**`/api/bundle`** — takes an `AdviceResult` and packages it into a ZIP/VPK archive using `archiver`, with MDL scripts, VQL scripts, steps, and optional SDK files.

**`scripts/ingest.ts`** — standalone BFS web crawler that fetches Veeva documentation from `veevavault.help` and `developer.veevavault.com`, saves to `data/veeva-docs.jsonl`, embeds each doc, and upserts into Qdrant.

## Key Files

- `lib/types.ts` — `SourceDoc` and `AdviceResult` type definitions (the central data contract)
- `lib/llm.ts` — Gemini generative API; parses JSON from response with regex fallback
- `lib/retrieval.ts` — Qdrant client + JSONL fallback retrieval logic
- `app/page.tsx` — single-page client component; all UI state lives here
