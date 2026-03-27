import { NextRequest } from "next/server";
import archiver from "archiver";
import { AdviceResult } from "../../../lib/types";

type BundleRequest = {
  kind: "sdk" | "vpk";
  payload: AdviceResult;
};

function sanitizePath(input: string): string {
  return input.replace(/^\//, "").replace(/\.{2,}/g, "");
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as BundleRequest;
  const kind = body.kind;
  const payload = body.payload;

  if (!payload) {
    return new Response("Missing payload.", { status: 400 });
  }

  const archive = archiver("zip", { zlib: { level: 9 } });
  const chunks: Buffer[] = [];

  archive.on("data", (chunk) => {
    chunks.push(chunk as Buffer);
  });

  archive.append(payload.recommendation ?? "", {
    name: "recommendation.md"
  });
  archive.append(payload.steps?.join("\n") ?? "", {
    name: "steps.txt"
  });
  archive.append(payload.scripts?.mdl ?? "", {
    name: "scripts/mdl.vdl"
  });
  archive.append(payload.scripts?.vql ?? "", {
    name: "scripts/vql.sql"
  });

  const sdkFiles = payload.sdk?.files ?? [];
  for (const file of sdkFiles) {
    archive.append(file.content ?? "", {
      name: `sdk/${sanitizePath(file.path || "placeholder.txt")}`
    });
  }

  archive.append(payload.sdk?.overview ?? "", {
    name: "sdk/overview.md"
  });

  if (kind === "vpk") {
    archive.append(
      JSON.stringify(
        {
          name: "veeva-solution-bundle",
          version: "0.1.0",
          description: "Generated bundle containing scripts and SDK assets."
        },
        null,
        2
      ),
      { name: "vpk/manifest.json" }
    );
  }

  await archive.finalize();
  const buffer = Buffer.concat(chunks);
  const filename = kind === "vpk" ? "veeva-solution.vpk" : "veeva-sdk.zip";

  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename=\"${filename}\"`
    }
  });
}
