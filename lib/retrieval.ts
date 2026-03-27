import fs from "node:fs";
import path from "node:path";
import { QdrantClient } from "@qdrant/js-client-rest";
import { embedText } from "./embeddings";
import { SourceDoc } from "./types";

const qdrantUrl = process.env.QDRANT_URL || "http://localhost:6333";
const qdrantApiKey = process.env.QDRANT_API_KEY;
const collection = process.env.QDRANT_COLLECTION || "veeva_docs";
const docsPath = path.join(process.cwd(), "data", "veeva-docs.jsonl");

let client: QdrantClient | null = null;

function getClient() {
  if (!client) {
    client = new QdrantClient({
      url: qdrantUrl,
      apiKey: qdrantApiKey
    });
  }
  return client;
}

export async function retrieveRelevantDocs(
  query: string,
  limit = 8
): Promise<SourceDoc[]> {
  try {
    const vector = await embedText(query);
    const response = await getClient().search(collection, {
      vector,
      limit,
      score_threshold: 0.5,
      with_payload: true
    });

    const docs = response.map((point) => {
      const payload = point.payload as {
        url: string;
        title: string;
        content: string;
      };
      return {
        url: payload.url,
        title: payload.title,
        content: payload.content
      };
    });

    if (docs.length) {
      return docs;
    }
  } catch (error) {
    console.warn("Qdrant search failed, falling back to local docs.", error);
  }

  if (!fs.existsSync(docsPath)) {
    return [];
  }

  const raw = fs.readFileSync(docsPath, "utf-8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, limit)
    .map((line) => JSON.parse(line) as SourceDoc);
}
