"use client";

import { useMemo, useState } from "react";

type ApiResponse = {
  requirement: string;
  recommendation: string;
  steps: string[];
  sdk: {
    overview: string;
    files: Array<{ path: string; content: string }>;
  };
  scripts: {
    mdl: string;
    vql: string;
  };
  sources: Array<{ url: string; title: string }>;
};

const starterText = "Describe the Vault domain, object types, workflows, and compliance needs. For example: configure a Quality Event intake process with approval routing, related CAPA records, and audit trail requirements.";

export default function Home() {
  const [requirement, setRequirement] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiResponse | null>(null);

  const canSubmit = requirement.trim().length > 12 && !loading;

  const wordCount = useMemo(() => requirement.trim().split(/\s+/).filter(Boolean).length, [requirement]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/advise", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ requirement })
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Request failed.");
      }

      const payload = (await response.json()) as ApiResponse;
      setResult(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unexpected error.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
  }

  async function handleDownloadBundle(kind: "sdk" | "vpk") {
    if (!result) {
      return;
    }
    const response = await fetch("/api/bundle", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ kind, payload: result })
    });

    if (!response.ok) {
      const message = await response.text();
      setError(message || "Bundle download failed.");
      return;
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = kind === "sdk" ? "veeva-sdk.zip" : "veeva-solution.vpk";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  }

  return (
    <main className="page">
      <section className="hero">
        <div className="hero__content">
          <p className="eyebrow">Veeva Vault Configuration Advisor</p>
          <h1>Turn complex configuration requests into best-practice build plans.</h1>
          <p className="lead">
            Paste a requirement, and get a consultant-grade recommendation, step-by-step configuration guide, and executable MDL/VQL scripts grounded in Veeva documentation.
          </p>
        </div>
        <div className="hero__panel">
          <form onSubmit={handleSubmit} className="form">
            <label className="label" htmlFor="requirement">Requirement prompt</label>
            <textarea
              id="requirement"
              name="requirement"
              placeholder={starterText}
              value={requirement}
              onChange={(event) => setRequirement(event.target.value)}
              rows={8}
            />
            <div className="form__meta">
              <span>{wordCount} words</span>
              <span>Min 12 words</span>
            </div>
            <button type="submit" className="cta" disabled={!canSubmit}>
              {loading ? "Analyzing..." : "Generate guidance"}
            </button>
            {error ? <p className="error">{error}</p> : null}
          </form>
        </div>
      </section>

      {result ? (
        <section className="result">
          <div className="result__header">
            <div>
              <p className="eyebrow">Configuration recommendation</p>
              <h2>Best-practice approach</h2>
            </div>
          <div className="result__actions">
            <button className="ghost" onClick={() => handleCopy(result.scripts.mdl)}>Copy MDL</button>
            <button className="ghost" onClick={() => handleCopy(result.scripts.vql)}>Copy VQL</button>
            <button className="ghost" onClick={() => handleDownloadBundle("sdk")}>Download SDK</button>
            <button className="ghost" onClick={() => handleDownloadBundle("vpk")}>Download VPK</button>
          </div>
          </div>

          <article className="card">
            <p>{result.recommendation}</p>
          </article>

          <div className="grid">
            <article className="card">
              <h3>Step-by-step configuration</h3>
              <ol>
                {(result.steps ?? []).map((step, index) => (
                  <li key={`${index}-${step.slice(0, 12)}`}>{step.replace(/^\d+\.\s*/, "")}</li>
                ))}
              </ol>
            </article>

            <article className="card">
              <h3>MDL script</h3>
              <pre>{result.scripts.mdl}</pre>
            </article>

            <article className="card">
              <h3>VQL script</h3>
              <pre>{result.scripts.vql}</pre>
            </article>

            <article className="card">
              <h3>SDK solution</h3>
              <p>{result.sdk.overview || "No SDK code needed for this requirement."}</p>
              {(result.sdk?.files ?? []).length ? (
                <div className="sdk-files">
                  {(result.sdk?.files ?? []).map((file) => (
                    <div key={file.path} className="sdk-file">
                      <h4>{file.path}</h4>
                      <pre>{file.content}</pre>
                    </div>
                  ))}
                </div>
              ) : null}
            </article>
          </div>

          <article className="sources">
            <h3>Documentation sources</h3>
            <ul>
              {(result.sources ?? []).map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.title}
                  </a>
                </li>
              ))}
            </ul>
          </article>
        </section>
      ) : null}
    </main>
  );
}
