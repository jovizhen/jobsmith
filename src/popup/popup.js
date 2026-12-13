import { getLastJob, getProfile } from "../shared/storage.js";

const els = {
  jobStatus: document.getElementById("job-status"),
  jobMeta: document.getElementById("job-meta"),
  jobTitle: document.getElementById("job-title"),
  jobCompany: document.getElementById("job-company"),
  jobFlags: document.getElementById("job-flags"),
  jobDescription: document.getElementById("job-description"),
  rewriteStatus: document.getElementById("rewrite-status"),
  suggestions: document.getElementById("suggestions"),
  resumePreview: document.getElementById("resume-preview"),
  fillPreview: document.getElementById("fill-preview"),
  fillStatus: document.getElementById("fill-status"),
  fillResults: document.getElementById("fill-results"),
  btnDownload: document.getElementById("btn-download"),
  btnConfirm: document.getElementById("btn-confirm-fill")
};

let currentJob = null;
let lastRewrite = null;

function setText(el, text) {
  el.textContent = text || "";
}

function showJob(job) {
  currentJob = job;
  if (!job) {
    els.jobMeta.classList.add("hidden");
    setText(els.jobStatus, "No job extracted yet.");
    return;
  }
  els.jobMeta.classList.remove("hidden");
  setText(els.jobStatus, job.url || "Job snapshot ready.");
  setText(els.jobTitle, job.title || "(untitled)");
  setText(els.jobCompany, job.company || "");
  setText(
    els.jobFlags,
    job.hasEasyApply ? "Easy Apply detected" : "Easy Apply not detected on this view"
  );
  setText(els.jobDescription, (job.description || "").slice(0, 1200));
}

async function bg(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

async function refreshJob() {
  setText(els.jobStatus, "Extracting…");
  const res = await bg("BG_EXTRACT_JOB");
  if (!res?.ok) {
    setText(els.jobStatus, res?.error || "Could not extract job. Are you on linkedin.com/jobs/?");
    return;
  }
  showJob(res.job);
}

document.getElementById("btn-options").addEventListener("click", () => bg("BG_OPEN_OPTIONS"));
document.getElementById("btn-extract").addEventListener("click", () => refreshJob());

document.getElementById("btn-rewrite").addEventListener("click", async () => {
  if (!currentJob?.description && !currentJob?.title) {
    setText(els.rewriteStatus, "Extract a job first.");
    return;
  }
  setText(els.rewriteStatus, "Generating…");
  els.suggestions.innerHTML = "";
  const res = await bg("BG_REWRITE_RESUME", { job: currentJob });
  if (!res?.ok) {
    setText(els.rewriteStatus, res?.error || "Rewrite failed");
    return;
  }
  lastRewrite = res.result;
  els.resumePreview.value = res.result.markdown || "";
  els.btnDownload.disabled = !res.result.markdown;
  setText(els.rewriteStatus, `Mode: ${res.result.mode}`);
  for (const s of res.result.suggestions || []) {
    const li = document.createElement("li");
    li.textContent = s;
    els.suggestions.appendChild(li);
  }
});

document.getElementById("btn-download").addEventListener("click", async () => {
  if (!lastRewrite?.markdown) return;
  const blob = new Blob([lastRewrite.markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const safeTitle = (currentJob?.title || "resume").replace(/[^\w\-]+/g, "_").slice(0, 60);
  const filename = `tailored-resume-${safeTitle}.md`;
  try {
    await chrome.downloads.download({ url, filename, saveAs: true });
  } catch {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  }
});

document.getElementById("btn-open-ea").addEventListener("click", async () => {
  const res = await bg("BG_OPEN_EASY_APPLY");
  setText(els.fillStatus, res?.ok ? "Clicked Easy Apply (if present)." : res?.error || "Failed");
});

document.getElementById("btn-discover").addEventListener("click", async () => {
  setText(els.fillStatus, "Scanning…");
  const res = await bg("BG_DISCOVER_FIELDS");
  if (!res?.ok) {
    setText(els.fillStatus, res?.error || "Scan failed — open the Easy Apply modal first.");
    return;
  }
  if (res.job) showJob(res.job);
  const fields = res.fields || [];
  setText(els.fillStatus, `Found ${fields.length} field(s).`);
  els.fillResults.innerHTML = "";
  for (const f of fields) {
    const li = document.createElement("li");
    li.textContent = `${f.label || "(no label)"} → ${f.key || "unmapped"}`;
    els.fillResults.appendChild(li);
  }
});

document.getElementById("btn-prepare").addEventListener("click", async () => {
  const profile = await getProfile();
  if (!profile.firstName && !profile.email) {
    setText(els.fillStatus, "Save your profile in Settings first.");
    return;
  }
  const res = await bg("BG_PREPARE_FILL");
  if (!res?.ok) {
    setText(els.fillStatus, res?.error || "Prepare failed");
    return;
  }
  els.fillPreview.classList.remove("hidden");
  const rows = (res.preview || [])
    .map((p) => `<tr><td>${escapeHtml(p.key)}</td><td>${escapeHtml(p.value)}</td></tr>`)
    .join("");
  els.fillPreview.innerHTML = `
    <p><strong>Will attempt to fill:</strong></p>
    <table>${rows || "<tr><td colspan='2'>No profile values set</td></tr>"}</table>
    <p class="muted small">Review this list, open Easy Apply, then confirm. Application is never submitted by this extension.</p>
  `;
  els.btnConfirm.disabled = !(res.preview || []).length;
  setText(els.fillStatus, "Preview ready. Confirm to fill the open form.");
});

document.getElementById("btn-confirm-fill").addEventListener("click", async () => {
  const ok = confirm(
    "Fill the open Easy Apply form with your saved profile?\n\nThis will NOT click Submit. You stay in control."
  );
  if (!ok) {
    setText(els.fillStatus, "Cancelled — nothing filled.");
    return;
  }
  setText(els.fillStatus, "Filling…");
  const res = await bg("BG_CONFIRM_FILL");
  if (!res?.ok) {
    setText(els.fillStatus, res?.error || "Fill failed");
    return;
  }
  els.btnConfirm.disabled = true;
  setText(els.fillStatus, "Fill complete. Review the LinkedIn form, then submit yourself if ready.");
  els.fillResults.innerHTML = "";
  for (const r of res.results || []) {
    const li = document.createElement("li");
    li.textContent = `${r.label || r.key}: ${r.status}${r.valuePreview ? ` ← ${r.valuePreview}` : ""}`;
    els.fillResults.appendChild(li);
  }
});

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

(async function init() {
  const cached = await getLastJob();
  if (cached) showJob(cached);
  await refreshJob().catch(() => {});
})();
