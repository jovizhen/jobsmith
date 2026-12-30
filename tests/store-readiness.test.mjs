import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const { classifyUrl, contentTier, isLikelyJobPage, detectSource } = require("../src/shared/detect.js");
const { createDrafts } = require("../src/shared/drafts.js");
const storage = require("../src/shared/storage.js");

const JOB_TEXT =
  "Responsibilities: build APIs. Qualifications: 5 years of experience with Go. Full-time role with salary and benefits.";

// Minimal document: a map from selector to text, attributes, or a node.
function fakeDoc({ title = "", body = "", nodes = {} }) {
  const toNode = (value) =>
    typeof value === "string"
      ? { textContent: value, getAttribute: (name) => (name === "content" ? value : null) }
      : { textContent: "", getAttribute: () => null, ...value };
  const all = (selector) => {
    const value = nodes[selector];
    if (value === undefined) return [];
    return (Array.isArray(value) ? value : [value]).map(toNode);
  };
  return {
    title,
    body: { innerText: body, textContent: body },
    querySelector: (selector) => all(selector)[0] || null,
    querySelectorAll: all,
  };
}

function fakeChrome(initial = {}) {
  const data = { ...initial };
  const listeners = { message: [], storage: [] };
  const chrome = {
    storage: {
      local: {
        get: async (key) => ({ [key]: data[key] }),
        set: async (patch) => Object.assign(data, patch),
      },
      onChanged: { addListener: (fn) => listeners.storage.push(fn) },
    },
    runtime: {
      onMessage: { addListener: (fn) => listeners.message.push(fn) },
      sendMessage: async () => {},
    },
  };
  return { chrome, data, listeners };
}

function loadScripts(files, extra = {}) {
  const context = vm.createContext({ URL, URLSearchParams, console, ...extra });
  for (const file of files) vm.runInContext(read(file), context, { filename: file });
  return context;
}

const SHARED = manifest.content_scripts[0].js.filter((f) => f !== "src/content/content.js");
const { Hirember } = loadScripts(SHARED);

test("manifest drops file access and the redundant host_permissions", () => {
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.content_scripts[0].matches, ["http://*/*", "https://*/*"]);
  assert.ok(!read("manifest.json").includes("file://"));
  for (const file of [...manifest.content_scripts[0].js, "src/consent/consent.html"]) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  }
});

test("known job sites match single postings only", () => {
  const id = "6ed76ce8-4156-4b60-b120-403538bd66cd";
  for (const url of [
    "https://www.linkedin.com/jobs/view/123456/",
    "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=123",
    "https://job-boards.greenhouse.io/acme/jobs/6280374004",
    "https://boards.greenhouse.io/embed/job_app?for=acme&token=1",
    `https://jobs.lever.co/acme/${id}`,
    `https://jobs.ashbyhq.com/acme/${id}`,
    "https://acme.wd5.myworkdayjobs.com/en-US/External/job/Remote/Engineer_R1",
    "https://careers.acme.com/positions/123?gh_jid=123",
  ]) assert.equal(classifyUrl(url), "posting", url);

  for (const url of [
    "https://www.linkedin.com/authwall?sessionRedirect=https://www.linkedin.com/jobs/view/1",
    "https://www.linkedin.com/jobs/",
    "https://job-boards.greenhouse.io/acme",
    "https://www.lever.co/",
    "https://jobs.lever.co/acme",
    "https://acme.com/careers/search?gh_jid=1",
    "https://acme.com/careers",
    "https://acme.com/careers/teams.html",
    "https://en.wikipedia.org/wiki/Steve_Jobs",
    "https://bank.example.com/apply/credit-card",
    "https://example.com/?next=linkedin.com/jobs/view/1",
    "file:///tmp/jobs/1.html",
  ]) assert.equal(classifyUrl(url), "", url);
  assert.equal(detectSource("https://job-boards.greenhouse.io/acme/jobs/1"), "greenhouse");
});

test("employer career pages need job-like content", () => {
  const url = "https://acme.com/careers/backend-engineer";
  assert.equal(classifyUrl(url), "career");
  assert.equal(isLikelyJobPage({ url, jobTitle: "Backend Engineer", text: JOB_TEXT }), true);
  assert.equal(isLikelyJobPage({ url, jobTitle: "Backend Engineer", text: "Welcome to Acme." }), false);
  assert.equal(
    isLikelyJobPage({ url, jobTitle: "Engineering", text: "Great benefits, salary, full-time, equal opportunity." }),
    false
  );
  assert.equal(isLikelyJobPage({ url, jobTitle: "Open roles", text: JOB_TEXT }), false);
  assert.equal(isLikelyJobPage({ url: "https://news.example.com/a", jobTitle: "Story", text: JOB_TEXT }), false);
  assert.equal(isLikelyJobPage({ url: "https://example.com/x", structured: true }), true);
  assert.equal(
    isLikelyJobPage({ url: "https://acme.wd5.myworkdayjobs.com/x/job/y", jobTitle: "Security Check" }),
    false
  );
});

test("ordinary pages are not job pages but still prefill the popup", () => {
  const doc = fakeDoc({
    title: "Cat - Wikipedia",
    body: "The cat is a small mammal.",
    nodes: {
      h1: "Cat",
      main: "The cat is a small mammal.",
      'meta[property="og:site_name"]': "Wikipedia",
      'input[type="file"]': { files: [{ name: "taxes.pdf" }] },
    },
  });
  const job = Hirember.extractJob(doc, "https://en.wikipedia.org/wiki/Cat");
  assert.equal(job.isJobPage, false);
  assert.equal(job.jobTitle, "Cat");
  assert.equal(job.url, "https://en.wikipedia.org/wiki/Cat");
  assert.equal(job.resumeFilename, "");
});

test("extractJob detects employer career pages and cleans the company", () => {
  const doc = fakeDoc({
    title: "Backend Engineer - Platform - Careers at Acme",
    body: JOB_TEXT,
    nodes: {
      h1: "Backend Engineer",
      main: JOB_TEXT,
      'input[type="file"]': [{ files: [{ name: "photo.png" }] }, { files: [{ name: "cv.pdf" }] }],
    },
  });
  const job = Hirember.extractJob(doc, "https://acme.com/careers/backend-engineer");
  assert.equal(job.isJobPage, true);
  assert.equal(job.company, "Acme");
  assert.equal(job.resumeFilename, "cv.pdf");
});

test("Greenhouse company is found on current and legacy boards", () => {
  const url = "https://job-boards.greenhouse.io/acme-labs/jobs/123";
  const base = { ".job__title h1": "Engineer at Scale", ".job__description": "Build things." };
  const extract = (extra) =>
    Hirember.extractJob(fakeDoc({ title: extra.title || "", nodes: { ...base, ...extra.nodes } }), url);

  const fromTitle = extract({ title: "Job Application for Engineer at Scale at Acme Labs Inc" });
  assert.equal(fromTitle.company, "Acme Labs Inc");
  assert.equal(fromTitle.jdSummary, "Build things.");
  assert.equal(fromTitle.isJobPage, true);
  assert.equal(
    extract({ nodes: { script: 'window.__remixContext = {"company_name":"Acme \\u0026 Co"};' } }).company,
    "Acme & Co"
  );
  assert.equal(
    extract({ nodes: { ".logo img": { getAttribute: () => "Acme Logo" } } }).company,
    "Acme"
  );
  assert.equal(extract({ nodes: { ".company-name": "at Acme" } }).company, "Acme");
  assert.equal(extract({}).company, "Acme Labs");
});

test("consent is off by default and tied to the disclosure version", () => {
  assert.equal(storage.isConsentGranted(undefined), false);
  assert.equal(storage.isConsentGranted(true), false);
  assert.equal(storage.isConsentGranted({ granted: false, version: storage.CONSENT_VERSION }), false);
  assert.equal(storage.isConsentGranted({ granted: true, version: storage.CONSENT_VERSION - 1 }), false);
  assert.equal(storage.isConsentGranted({ granted: true, version: storage.CONSENT_VERSION }), true);
});

test("content script touches no page data before consent", async () => {
  const { chrome, data, listeners } = fakeChrome();
  const touched = [];
  const spy = (name) =>
    new Proxy({}, { get: (_t, prop) => { touched.push(`${name}.${String(prop)}`); return () => []; } });
  const context = loadScripts(SHARED, {
    chrome,
    document: spy("document"),
    location: spy("location"),
    window: spy("window"),
    sessionStorage: spy("sessionStorage"),
    MutationObserver: function () { touched.push("observer"); },
  });
  vm.runInContext(read("src/content/content.js"), context);
  await new Promise((r) => setTimeout(r, 10));

  for (const type of ["HIREMBER_GET_PAGE", "HIREMBER_RESCAN"]) {
    const reply = await new Promise((resolve) => listeners.message[0]({ type }, {}, resolve));
    assert.equal(reply.ok, false);
    assert.equal(reply.consent, false);
  }
  listeners.storage[0]({ applications: { newValue: [] }, bookmarks: { newValue: [] } }, "local");
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(touched, []);

  await context.Hirember.setConsent(true);
  assert.equal(await context.Hirember.hasConsent(), true);
  await context.Hirember.setConsent(false);
  assert.equal(data.consent.granted, false);
});

test("drafts keep edits per page and follow fresh values elsewhere", () => {
  const drafts = createDrafts();
  const a = { company: "Acme", jobTitle: "Engineer", url: "https://a.test/1" };
  const b = { company: "Northwind", jobTitle: "Designer", url: "https://b.test/2" };

  assert.equal(drafts.stash("a", a, { ...a, notes: "" }), false);
  drafts.stash("a", a, { ...a, jobTitle: "Staff Engineer", notes: "Call Sam" });
  assert.equal(drafts.resolve("b", b).notes, "");
  assert.equal(drafts.resolve("b", b).jobTitle, "Designer");

  const back = drafts.resolve("a", { ...a, company: "Acme Inc" });
  assert.equal(back.jobTitle, "Staff Engineer");
  assert.equal(back.notes, "Call Sam");
  assert.equal(back.company, "Acme Inc");

  drafts.markSaved("a", back);
  assert.equal(drafts.stash("a", a, back), false);
  assert.equal(drafts.resolve("a", a).notes, "Call Sam");
  drafts.clearAll();
  assert.equal(drafts.resolve("a", a).notes, "");
});

test("the extension is named Hirember everywhere users see it", () => {
  assert.equal(manifest.name, "Hirember — Job Application Tracker");
  assert.equal(manifest.action.default_title, "Hirember");
  for (const file of ["src/popup/popup.html", "src/consent/consent.html", "src/consent/consent.js", "src/content/content.js"]) {
    assert.match(read(file), /Hirember/, file);
  }
  const files = ["manifest.json", "README.md"];
  for (const dir of ["src", "docs", "fixtures"]) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) files.push(path.relative(ROOT, path.join(entry.parentPath, entry.name)));
    }
  }
  for (const file of files) assert.doesNotMatch(read(file), /jobsmith/i, file);
});

test("records saved before the rename are still readable", async () => {
  const application = { id: "a1", company: "Acme", jobTitle: "Engineer", url: "https://a.test/1", normalizedUrl: "https://a.test/1" };
  const bookmark = { id: "b1", company: "Northwind", jobTitle: "Designer", url: "https://b.test/2", normalizedUrl: "https://b.test/2" };
  const { chrome } = fakeChrome({
    applications: [application],
    bookmarks: [bookmark],
    consent: { granted: true, version: 1, grantedAt: "2026-12-30T12:00:00.000Z" },
  });
  const { Hirember: api } = loadScripts(SHARED, { chrome });
  assert.equal((await api.getApplications())[0].id, "a1");
  assert.equal((await api.getBookmarks())[0].id, "b1");
  assert.equal(await api.hasConsent(), true);
});

// Modeled on a live posting served from /apply/<slug> with no structured data.
const APPLY_URL =
  "https://experts.afterquery.com/apply/computational-physics-researcher?src=Indeed&loc=remote-us&jid=AQ4-hs-physics-astrophysicist-us-remote";
const APPLY_TITLE = "Computational Physics & Astrophysics Researcher (Task Author)";
const APPLY_TEXT = [
  APPLY_TITLE,
  "Remote Contract $100/hr",
  "What you'll need 1 step",
  "Job Description",
  "Turn computational work from your own physics research into paid evaluation tasks for AI models.",
  "Requirements",
  "Hands-on experience writing your own code, preferably Python, to simulate or analyze physical systems.",
  "Work authorization: Must be able to work as an independent contractor without visa sponsorship.",
  "Why Apply",
  "Work on your own schedule: task-based, not a fixed hourly commitment.",
  "Responsibilities",
  "Design and author original research-grade evaluation tasks based on your own computational work.",
  "Required Qualifications",
  "Able to work independently and manage your own time.",
  "Hourly rate $100/hr",
  "Job Type Contract",
].join("\n");

test("job postings on /apply/ URLs are detected", () => {
  const doc = fakeDoc({
    title: "AfterQuery Experts - Transform the Future of Technology",
    body: APPLY_TEXT,
    nodes: { h1: APPLY_TITLE, main: APPLY_TEXT },
  });
  for (const url of [APPLY_URL, APPLY_URL.split("?")[0], "https://experts.afterquery.com/x?jid=42"]) {
    assert.equal(contentTier(url), "apply", url);
    const job = Hirember.extractJob(doc, url);
    assert.equal(job.isJobPage, true, url);
    assert.equal(job.jobTitle, APPLY_TITLE);
    assert.equal(job.company, "AfterQuery Experts");
  }
});

test("other application-style and unrecognized posting URLs are detected", () => {
  const contract =
    "Remote · Contract · $45-75/hr, paid weekly · 10-20 hrs/week. What the work involves: writing realistic engineering tasks. " +
    "What we're looking for: solid professional software engineering experience. How it works: a short screener and a brief AI interview. " +
    "Contract & Payment Terms: You will be engaged as an independent contractor. This is a fully remote opportunity.";
  assert.equal(isLikelyJobPage({ url: "https://example.com/apply/start/abc", jobTitle: "Coding Benchmarks", text: contract }), true);

  const form =
    "Apply for this role. First name. Last name. Email. Upload your resume. Cover letter. " +
    "Are you legally authorized to work in the United States? Will you now or in the future require visa sponsorship? " +
    "Tell us why you are interested in joining our team and what you would like to work on here. Submit application.";
  assert.equal(isLikelyJobPage({ url: "https://example.com/apply/123", jobTitle: "Data Analyst", text: form, hasForm: true }), true);

  for (const url of ["https://example.com/roles/analyst", "https://example.com/tech-jobs/nyc/analyst", "https://example.com/view?id=9"]) {
    assert.equal(isLikelyJobPage({ url, jobTitle: "Analyst", text: APPLY_TEXT, hasApply: true, applyCount: 1 }), true, url);
  }
});

test("non-job application pages and ordinary pages stay quiet", () => {
  const filler = " Please review the details below carefully before you continue with the next step.".repeat(4);
  const quiet = [
    ["https://bank.example.com/apply/credit-card", "Rewards Credit Card",
      "Requirements: 2 years of experience managing credit. Responsibilities of the cardholder. Earn a full-time income. Salary and benefits. Annual percentage rate and credit score apply."],
    ["https://school.example.com/apply/mba", "MBA Program",
      "What you'll do: study finance. Requirements: 3 years of work experience, transcripts, and a resume. Full-time or part-time. Tuition and admissions details. How to apply."],
    ["https://example.com/opportunity/grant-1", "Community Health Program",
      "Responsibilities of the recipient. Requirements. Full-time staff. Compensation limits. How to apply."],
    ["https://example.com/apply", "Apply for benefits", "Apply for retirement benefits online. Requirements and eligibility."],
  ];
  for (const [url, jobTitle, text] of quiet) {
    assert.equal(isLikelyJobPage({ url, jobTitle, text: text + filler, hasApply: true, applyCount: 1, hasForm: true }), false, url);
  }
  const strong = { jobTitle: "Researcher", text: APPLY_TEXT, hasApply: true, applyCount: 1 };
  for (const url of [
    "https://example.com/",
    "https://example.com/blog/post-1",
    "https://example.com/careers",
    "https://example.com/search",
    "https://mail.google.com/mail/u/0/",
    "https://docs.google.com/document/d/1",
    "https://www.linkedin.com/feed/",
    "file:///tmp/apply/x",
  ]) assert.equal(isLikelyJobPage({ ...strong, url }), false, url);
  // Unrecognized URLs also need a way to apply and a single posting.
  assert.equal(isLikelyJobPage({ url: "https://example.com/x", jobTitle: "Researcher", text: APPLY_TEXT }), false);
  assert.equal(isLikelyJobPage({ ...strong, url: "https://example.com/x", applyCount: 12 }), false);
  assert.equal(isLikelyJobPage({ ...strong, url: "https://example.com/x", jobTitle: "Researcher job description template" }), false);
  assert.equal(isLikelyJobPage({ ...strong, url: APPLY_URL, jobTitle: "Vercel Security Checkpoint" }), false);
});

test("the extension's own card is not read as the job title", () => {
  const own = { textContent: "Hirember", closest: () => ({}), getAttribute: () => null };
  const doc = fakeDoc({ title: "Data Analyst | Acme", body: APPLY_TEXT, nodes: { h2: own, main: APPLY_TEXT } });
  assert.equal(Hirember.extractJob(doc, "https://acme.com/apply/analyst").jobTitle, "Data Analyst");
  assert.equal(Hirember.extractJob(doc, "https://acme.com/about").jobTitle, "Data Analyst");
});

test("company comes from 'Role at Company · Board' titles", () => {
  const doc = fakeDoc({ title: "HR Expert at AfterQuery · Keywork", body: APPLY_TEXT, nodes: { h1: "HR Expert" } });
  assert.equal(Hirember.extractJob(doc, "https://joinkeywork.com/jobs/1").company, "AfterQuery");
});
