import { NextRequest, NextResponse } from "next/server";
import { generateAdvice } from "../../../lib/llm";
import { buildPrompt } from "../../../lib/prompt";
import { retrieveRelevantDocs } from "../../../lib/retrieval";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { requirement?: string };
    const requirement = body.requirement?.trim();

    if (!requirement || requirement.length < 12) {
      return NextResponse.json(
        { error: "Requirement prompt is too short." },
        { status: 400 }
      );
    }

    const docs = await retrieveRelevantDocs(requirement);
    const prompt = buildPrompt(requirement, docs);
    const advice = await generateAdvice(prompt);

    return NextResponse.json({
      ...advice,
      requirement,
      sdk: advice.sdk ?? { overview: "", files: [] },
      sources: docs.map((doc) => ({ url: doc.url, title: doc.title }))
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
