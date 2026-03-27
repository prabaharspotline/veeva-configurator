/* eslint-disable no-console */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { QdrantClient } from "@qdrant/js-client-rest";
import { embedText } from "../lib/embeddings";

const outputPath = path.join(process.cwd(), "data", "veeva-docs.jsonl");
const startUrls = [
  "https://veevavault.help/",
  "https://developer.veevavault.com/mdl/",
  "https://developer.veevavault.com/vql/"
];

const maxPages = Number(process.env.INGEST_MAX_PAGES || 80);
const allowHosts = new Set(["veevavault.help", "developer.veevavault.com"]);
const qdrantUrl = process.env.QDRANT_URL || "http://localhost:6333";
const qdrantApiKey = process.env.QDRANT_API_KEY;
const collection = process.env.QDRANT_COLLECTION || "veeva_docs";

function toId(input: string): string {
  const hash = crypto.createHash("sha256").update(input).digest("hex");
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    hash.slice(12, 16),
    hash.slice(16, 20),
    hash.slice(20, 32)
  ].join("-");
}

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url;
  }
}

function extractText(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const text = withoutScripts.replace(/<[^>]+>/g, " ");
  return text.replace(/\s+/g, " ").trim();
}

function extractTitle(html: string): string {
  const match = html.match(/<title>([^<]*)<\/title>/i);
  return match?.[1]?.trim() || "Veeva Documentation";
}

function extractLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const regex = /href=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null = null;
  while ((match = regex.exec(html)) !== null) {
    const href = match[1];
    if (href.startsWith("#") || href.startsWith("mailto:")) {
      continue;
    }
    try {
      const resolved = new URL(href, baseUrl).toString();
      links.push(resolved);
    } catch {
      continue;
    }
  }
  return links;
}

async function crawl() {
  const queue = [...startUrls];
  const visited = new Set<string>();
  const docs: Array<{ url: string; title: string; content: string }> = [];

  while (queue.length && docs.length < maxPages) {
    const current = normalizeUrl(queue.shift() as string);
    if (visited.has(current)) {
      continue;
    }

    visited.add(current);

    let url: URL;
    try {
      url = new URL(current);
    } catch {
      continue;
    }

    if (!allowHosts.has(url.hostname)) {
      continue;
    }

    console.log(`Fetching ${current}`);
    const response = await fetch(current);
    if (!response.ok) {
      continue;
    }

    const html = await response.text();
    const title = extractTitle(html);
    const content = extractText(html).slice(0, 2000);

    if (content.length > 200) {
      docs.push({ url: current, title, content });
    }

    const links = extractLinks(html, current)
      .map(normalizeUrl)
      .filter((link) => !visited.has(link));
    queue.push(...links);
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const stream = fs.createWriteStream(outputPath, "utf-8");
  for (const doc of docs) {
    stream.write(`${JSON.stringify(doc)}\n`);
  }
  stream.end();

  console.log(`Saved ${docs.length} documents to ${outputPath}`);

  if (!docs.length) {
    return;
  }

  const client = new QdrantClient({ url: qdrantUrl, apiKey: qdrantApiKey });
  const firstEmbedding = await embedText(docs[0].content);
  const vectorSize = firstEmbedding.length;

  const existing = await client.getCollections();
  const hasCollection = existing.collections.some(
    (item) => item.name === collection
  );

  if (!hasCollection) {
    await client.createCollection(collection, {
      vectors: {
        size: vectorSize,
        distance: "Cosine"
      }
    });
  }

  const points = [];
  points.push({
    id: toId(docs[0].url),
    vector: firstEmbedding,
    payload: docs[0]
  });

  for (const doc of docs.slice(1)) {
    const embedding = await embedText(doc.content);
    points.push({
      id: toId(doc.url),
      vector: embedding,
      payload: doc
    });
  }

  await client.upsert(collection, {
    wait: true,
    points
  });

  console.log(`Upserted ${points.length} vectors into ${collection}.`);
}

crawl().catch((error) => {
  console.error(error);
  process.exit(1);
});
