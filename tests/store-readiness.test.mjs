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
const { classifyUrl, isLikelyJobPage, detectSource } = require("../src/shared/detect.js");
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
