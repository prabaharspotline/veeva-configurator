import Anthropic from "@anthropic-ai/sdk";
import {
  BedrockRuntimeClient,
  ConverseCommand
} from "@aws-sdk/client-bedrock-runtime";
import { AdviceResult } from "./types";

async function generateWithGemini(prompt: string): Promise<string> {
  const baseUrl =
    process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-1.5-flash";

  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY. Set it in your environment.");
  }

  const response = await fetch(
    `${baseUrl}/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: "You are a Veeva Vault configuration consultant. Respond ONLY with valid JSON matching the expected schema."
            }
          ]
        },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
      })
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Gemini LLM request failed.");
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const content = payload.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!content) throw new Error("Empty Gemini response.");
  return content;
}

async function generateWithOllama(prompt: string): Promise<string> {
  const baseUrl = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  const model = process.env.OLLAMA_MODEL || "llama3";

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      format: "json",
      messages: [
        {
          role: "system",
          content:
            "You are a Veeva Vault configuration consultant. Respond ONLY with valid JSON matching the expected schema."
        },
        { role: "user", content: prompt }
      ],
      options: { temperature: 0.2 }
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Ollama LLM request failed.");
  }

  const payload = (await response.json()) as {
    message?: { content?: string };
  };

  const content = payload.message?.content?.trim();
  if (!content) throw new Error("Empty Ollama response.");
  return content;
}

async function generateWithClaude(prompt: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const model = process.env.CLAUDE_MODEL || "claude-opus-4-6";

  if (!apiKey) {
    throw new Error("Missing ANTHROPIC_API_KEY. Set it in your environment.");
  }

  const client = new Anthropic({ apiKey });

  const stream = client.messages.stream({
    model,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system:
      "You are a Veeva Vault configuration consultant. Respond ONLY with valid JSON matching the expected schema. Do not include any text outside the JSON object.",
    messages: [{ role: "user", content: prompt }]
  });

  const message = await stream.finalMessage();

  const textBlock = message.content.find((b) => b.type === "text");
  const content = textBlock && "text" in textBlock ? textBlock.text.trim() : "";
  if (!content) throw new Error("Empty Claude response.");
  return content;
}

async function generateWithBedrock(prompt: string): Promise<string> {
  const region = process.env.AWS_REGION || "us-east-1";
  const model =
    process.env.AWS_BEDROCK_LLM_MODEL || "mistral.mistral-large-3-675b-instruct";

  const client = new BedrockRuntimeClient({ region });

  const command = new ConverseCommand({
    modelId: model,
    system: [
      {
        text: "You are a Veeva Vault configuration consultant. Respond ONLY with valid JSON matching the expected schema. Do not include any text outside the JSON object."
      }
    ],
    messages: [{ role: "user", content: [{ text: prompt }] }],
    inferenceConfig: { maxTokens: 16000, temperature: 0.2 }
  });

  const response = await client.send(command);

  const content =
    response.output?.message?.content
      ?.filter((b) => b.text !== undefined)
      .map((b) => b.text)
      .join("")
      .trim() ?? "";

  if (!content) throw new Error("Empty Bedrock response.");
  return content;
}

function parseAdviceResult(content: string): AdviceResult {
  try {
    return JSON.parse(content) as AdviceResult;
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as AdviceResult;
      } catch {
        throw new Error("Failed to parse LLM response as JSON.");
      }
    }
    throw new Error("Failed to parse LLM response as JSON.");
  }
}

export async function generateAdvice(prompt: string): Promise<AdviceResult> {
  const provider = process.env.LLM_PROVIDER || "gemini";
  const raw =
    provider === "ollama"
      ? await generateWithOllama(prompt)
      : provider === "claude"
        ? await generateWithClaude(prompt)
        : provider === "bedrock"
          ? await generateWithBedrock(prompt)
          : await generateWithGemini(prompt);

  return parseAdviceResult(raw);
}
