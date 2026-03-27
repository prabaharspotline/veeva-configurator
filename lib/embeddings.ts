import {
  BedrockRuntimeClient,
  InvokeModelCommand
} from "@aws-sdk/client-bedrock-runtime";

async function embedWithGemini(input: string): Promise<number[]> {
  const baseUrl =
    process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_EMBED_MODEL || "text-embedding-004";

  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY. Set it in your environment.");
  }

  const useEmbedText = model.startsWith("embedding-gecko-");
  const endpoint = useEmbedText ? "embedText" : "embedContent";
  const body = useEmbedText
    ? { text: input }
    : { content: { parts: [{ text: input }] } };

  const response = await fetch(
    `${baseUrl}/models/${model}:${endpoint}?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Gemini embedding request failed.");
  }

  const payload = (await response.json()) as {
    embedding?: { values?: number[] };
    embeddings?: Array<{ values?: number[] }>;
  };

  const embedding =
    payload.embedding?.values ?? payload.embeddings?.[0]?.values;
  if (!embedding) throw new Error("Empty Gemini embedding response.");
  return embedding;
}

async function embedWithOllama(input: string): Promise<number[]> {
  const baseUrl = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  const model = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

  const response = await fetch(`${baseUrl}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt: input })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Ollama embedding request failed.");
  }

  const payload = (await response.json()) as { embedding?: number[] };
  if (!payload.embedding) throw new Error("Empty Ollama embedding response.");
  return payload.embedding;
}

async function embedWithBedrock(input: string): Promise<number[]> {
  const region = process.env.AWS_REGION || "us-east-1";
  const model =
    process.env.AWS_BEDROCK_EMBEDDING_MODEL || "amazon.titan-embed-text-v2:0";

  const client = new BedrockRuntimeClient({ region });

  const command = new InvokeModelCommand({
    modelId: model,
    contentType: "application/json",
    accept: "application/json",
    body: JSON.stringify({ inputText: input, dimensions: 1024, normalize: true })
  });

  const response = await client.send(command);
  const payload = JSON.parse(Buffer.from(response.body).toString("utf-8")) as {
    embedding?: number[];
  };

  if (!payload.embedding) throw new Error("Empty Bedrock embedding response.");
  return payload.embedding;
}

export async function embedText(input: string): Promise<number[]> {
  const provider = process.env.EMBED_PROVIDER || "gemini";
  if (provider === "ollama") return embedWithOllama(input);
  if (provider === "bedrock") return embedWithBedrock(input);
  return embedWithGemini(input);
}
