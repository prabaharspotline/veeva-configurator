import { SourceDoc } from "./types";

export function buildPrompt(requirement: string, docs: SourceDoc[]): string {
  if (!docs.length) {
    return [
      "You are a Veeva Vault configuration consultant.",
      "IMPORTANT: No relevant documentation was found for the requirement below.",
      "Respond with a JSON object where the recommendation field states that no relevant documentation was found and the other fields are empty defaults.",
      "Return JSON with this shape:",
      '{\n  "requirement": string,\n  "recommendation": string,\n  "steps": [],\n  "sdk": { "overview": "", "files": [] },\n  "scripts": { "mdl": "", "vql": "" },\n  "sources": []\n}',
      "\nUser requirement:\n" + requirement
    ].join("\n\n");
  }

  const context = docs
    .map(
      (doc, index) =>
        `[SOURCE ${index + 1}]\nTitle: ${doc.title}\nURL: ${doc.url}\nContent:\n${doc.content}`
    )
    .join("\n\n---\n\n");

  return [
    "You are a Veeva Vault configuration consultant.",
    "RETRIEVED DOCUMENTATION (your ONLY allowed knowledge source):\n\n" + context,
    "STRICT RULES — you MUST follow all of these:",
    "1. Base every recommendation, step, MDL script, and VQL script EXCLUSIVELY on the retrieved documentation above.",
    "2. Do NOT use any knowledge from your training data that is not confirmed by the retrieved documentation.",
    "3. If the retrieved documentation does not contain enough information to answer part of the requirement, explicitly state what is missing in the recommendation field instead of guessing.",
    "4. Every claim in the recommendation must be traceable to a specific source by its URL.",
    "5. Only propose SDK code if it is explicitly supported by the retrieved documentation and configuration alone cannot satisfy the requirement.",
    "Return a single JSON object with this exact shape:",
    '{\n  "requirement": string,\n  "recommendation": string,\n  "steps": string[],\n  "sdk": { "overview": string, "files": { "path": string, "content": string }[] },\n  "scripts": { "mdl": string, "vql": string },\n  "sources": { "url": string, "title": string }[]\n}',
    "MDL and VQL scripts must be copy-paste ready. If a script cannot be derived from the documentation, set the field to an empty string.",
    "\nUser requirement:\n" + requirement
  ].join("\n\n");
}
