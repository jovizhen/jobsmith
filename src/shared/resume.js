/**
 * Resume rewrite: offline stub (always works) + optional OpenAI-compatible API.
 */

function keywordHits(jobDescription, resumeText) {
  const stop = new Set([
    "and", "the", "for", "with", "you", "your", "our", "are", "this", "that",
    "will", "have", "from", "job", "role", "work", "team", "experience", "years"
  ]);
  const words = (jobDescription || "")
    .toLowerCase()
    .match(/[a-z][a-z0-9+.#-]{2,}/g) || [];
  const counts = new Map();
  for (const w of words) {
    if (stop.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  const resumeLower = (resumeText || "").toLowerCase();
  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([term]) => term);
  const present = ranked.filter((t) => resumeLower.includes(t));
  const missing = ranked.filter((t) => !resumeLower.includes(t));
  return { present, missing, ranked };
}

export function buildBaseResumeMarkdown(profile) {
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ") || "Candidate";
  const contact = [profile.email, profile.phone, profile.city, profile.state, profile.country]
    .filter(Boolean)
    .join(" · ");
  const lines = [
    `# ${name}`,
    contact,
    profile.linkedInUrl || "",
    "",
    "## Summary",
    profile.summary || profile.resumeText || "_Add a summary in Options._",
    "",
    "## Experience",
    profile.experience || "_Add experience in Options._",
    "",
    "## Education",
    profile.education || "_Add education in Options._",
    "",
    "## Skills",
    profile.skills || "_Add skills in Options._",
    ""
  ];
  if (profile.resumeText && !profile.summary) {
    lines.push("## Full resume text", "", profile.resumeText, "");
  }
  return lines.filter((line, i, arr) => !(line === "" && arr[i - 1] === "")).join("\n");
}

export function offlineRewrite({ profile, job }) {
  const base = buildBaseResumeMarkdown(profile);
  const title = job?.title || "Target role";
  const company = job?.company || "Company";
  const { present, missing } = keywordHits(job?.description || "", base);

  const tailoredSummary = [
    `Tailored for **${title}** at **${company}**.`,
    profile.summary || "Experienced professional seeking a strong match for this role.",
    present.length
      ? `Highlighted alignment with: ${present.slice(0, 8).join(", ")}.`
      : "Emphasize measurable impact and relevant domain experience.",
    missing.length
      ? `Suggested keywords to weave in (if truthful): ${missing.slice(0, 8).join(", ")}.`
      : ""
  ]
    .filter(Boolean)
    .join(" ");

  const suggestions = [
    `Lead the summary with fit for "${title}".`,
    present.length
      ? `Keep emphasizing: ${present.slice(0, 6).join(", ")}.`
      : "Mirror language from the job description where accurate.",
    missing.length
      ? `Consider adding concrete examples for: ${missing.slice(0, 6).join(", ")}.`
      : "Job keywords already appear well covered.",
    "Do not invent employers, titles, or dates — only rephrase and prioritize truthfully."
  ];

  const markdown = base
    .replace(/## Summary\n[\s\S]*?(?=\n## )/, `## Summary\n${tailoredSummary}\n\n`)
    .concat(
      "\n## Tailoring notes (demo stub)\n",
      suggestions.map((s) => `- ${s}`).join("\n"),
      "\n"
    );

  return {
    mode: "offline-stub",
    markdown,
    suggestions,
    keywords: { present, missing }
  };
}

export async function llmRewrite({ profile, job, settings }) {
  const base = buildBaseResumeMarkdown(profile);
  const system = `You rewrite resumes for a specific job. Output Markdown only.
Rules:
- Keep facts truthful; never invent jobs, degrees, or metrics.
- Prioritize skills and bullets that match the job description.
- Start with # Name, then contact, Summary, Experience, Education, Skills.
- Keep it concise and ATS-friendly.`;

  const user = `Job title: ${job?.title || ""}
Company: ${job?.company || ""}
Job description:
${(job?.description || "").slice(0, 8000)}

Base resume / profile:
${base}`;

  const url = `${(settings.apiBaseUrl || "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.apiKey}`
    },
    body: JSON.stringify({
      model: settings.model || "gpt-4o-mini",
      temperature: 0.3,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    })
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`LLM request failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  const markdown = data?.choices?.[0]?.message?.content?.trim();
  if (!markdown) throw new Error("LLM returned empty content");

  const { present, missing } = keywordHits(job?.description || "", markdown);
  return {
    mode: "llm",
    markdown,
    suggestions: [
      "Generated via configured API. Review carefully before uploading.",
      present.length ? `Matched keywords: ${present.slice(0, 8).join(", ")}` : null,
      missing.length ? `Still light on: ${missing.slice(0, 6).join(", ")}` : null
    ].filter(Boolean),
    keywords: { present, missing }
  };
}

export async function rewriteResume({ profile, job, settings }) {
  const canLlm = settings?.apiKey && !settings?.useOfflineStub;
  if (canLlm) {
    try {
      return await llmRewrite({ profile, job, settings });
    } catch (err) {
      const stub = offlineRewrite({ profile, job });
      stub.mode = "offline-stub-fallback";
      stub.suggestions = [
        `LLM failed (${err.message}); showing offline stub instead.`,
        ...stub.suggestions
      ];
      return stub;
    }
  }
  return offlineRewrite({ profile, job });
}

export function profileToFillMap(profile) {
  return {
    firstName: profile.firstName || "",
    lastName: profile.lastName || "",
    email: profile.email || "",
    phone: profile.phone || "",
    city: profile.city || "",
    location: [profile.city, profile.state, profile.country].filter(Boolean).join(", "),
    linkedIn: profile.linkedInUrl || "",
    summary: profile.summary || ""
  };
}
