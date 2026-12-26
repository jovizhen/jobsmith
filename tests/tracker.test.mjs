import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { normalizeUrl } = require("../src/shared/url.js");
const {
  isHighlySimilar,
  summarize,
  JACCARD_THRESHOLD,
  LEVENSHTEIN_THRESHOLD,
} = require("../src/shared/text.js");
const { findDuplicate } = require("../src/shared/match.js");
const { findBookmark, buildBookmark } = require("../src/shared/storage.js");

test("normalizeUrl strips hash, trailing slash, and tracking params", () => {
  const raw =
    "https://Jobs.Example.com/roles/frontend/?utm_source=li&utm_campaign=spring&refId=abc&keep=1#apply";
  assert.equal(
    normalizeUrl(raw),
    "https://jobs.example.com/roles/frontend?keep=1"
  );
});

test("normalizeUrl treats LinkedIn tracking URLs as the same job", () => {
  const a =
    "https://www.linkedin.com/jobs/view/123456/?trackingId=xyz&refId=abc";
  const b = "https://www.linkedin.com/jobs/view/123456";
  assert.equal(normalizeUrl(a), normalizeUrl(b));
});

test("company and title similarity requires both fields", () => {
  assert.equal(isHighlySimilar("Acme Corp", "Acme Corporation", "company"), true);
  assert.equal(
    isHighlySimilar("Senior Frontend Engineer", "Sr. Frontend Engineer", "title"),
    true
  );
  assert.equal(isHighlySimilar("Acme Corp", "Northwind", "company"), false);
  assert.equal(
    isHighlySimilar("Senior Frontend Engineer", "Backend Engineer", "title"),
    false
  );
});

test("findDuplicate prefers exact URL over similar titles", () => {
  const applications = [
    {
      id: "1",
      company: "Acme Corp",
      jobTitle: "Senior Frontend Engineer",
      url: "https://example.com/jobs/1?utm_source=x",
      normalizedUrl: normalizeUrl("https://example.com/jobs/1?utm_source=x"),
    },
  ];
  const exact = findDuplicate(
    {
      url: "https://example.com/jobs/1/",
      company: "Other",
      jobTitle: "Other",
    },
    applications
  );
  assert.equal(exact.level, "strong");

  const similar = findDuplicate(
    {
      url: "https://example.com/jobs/99",
      company: "Acme Corporation",
      jobTitle: "Sr. Frontend Engineer",
    },
    applications
  );
  assert.equal(similar.level, "medium");

  const none = findDuplicate(
    {
      url: "https://example.com/jobs/2",
      company: "Northwind",
      jobTitle: "Backend Engineer",
    },
    applications
  );
  assert.equal(none, null);
});

test("a newly stored row matches its own URL, so UI must check duplicates before save", () => {
  const job = {
    url: "https://example.com/jobs/1",
    company: "Acme Corp",
    jobTitle: "Senior Frontend Engineer",
  };
  assert.equal(findDuplicate(job, []), null);
  const saved = [
    {
      id: "1",
      company: job.company,
      jobTitle: job.jobTitle,
      url: job.url,
      normalizedUrl: normalizeUrl(job.url),
    },
  ];
  assert.equal(findDuplicate(job, saved).level, "strong");
});

test("bookmarks are not treated as applied duplicates", () => {
  const job = {
    url: "https://example.com/jobs/1",
    company: "Acme Corp",
    jobTitle: "Senior Frontend Engineer",
  };
  const bookmark = buildBookmark(job);
  assert.equal(bookmark.normalizedUrl, normalizeUrl(job.url));
  assert.equal(findBookmark(job, [bookmark]).id, bookmark.id);
  assert.equal(findDuplicate(job, []), null);
});

test("summarize keeps about 200-300 characters", () => {
  const text = "word ".repeat(80);
  const summary = summarize(text, 250);
  assert.ok(summary.length <= 251);
  assert.ok(summary.length >= 200);
  assert.equal(JACCARD_THRESHOLD, 0.75);
  assert.equal(LEVENSHTEIN_THRESHOLD, 0.85);
});
