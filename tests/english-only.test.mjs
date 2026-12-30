import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set([".git", "node_modules", ".chrome-profile", "tmp"]);
const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".zip"]);

// CJK scripts plus CJK and full-width punctuation.
const CJK_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}]/u;
const CJK_PUNCTUATION = [
  [0x3000, 0x303f],
  [0xff00, 0xffef],
];

function containsCjk(text) {
  if (CJK_SCRIPT.test(text)) return true;
  for (const char of text) {
    const code = char.codePointAt(0);
    if (CJK_PUNCTUATION.some(([start, end]) => code >= start && code <= end)) return true;
  }
  return false;
}

function fromCodePoint(code) {
  return code <= 0x10ffff ? String.fromCodePoint(code) : "";
}

// Decode escaped characters so they cannot slip past the check.
function decodeEscapes(text) {
  return text
    .replace(/\\u\{([0-9a-f]+)\}/gi, (_, hex) => fromCodePoint(parseInt(hex, 16)))
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex) => fromCodePoint(parseInt(hex, 16)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => fromCodePoint(parseInt(dec, 10)));
}

function hasCjk(text) {
  return containsCjk(text) || containsCjk(decodeEscapes(text));
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : listFiles(full);
    if (!entry.isFile() || BINARY_EXT.has(path.extname(entry.name).toLowerCase())) return [];
    return [full];
  });
}

test("app source, fixtures, tests, and docs contain no CJK characters", () => {
  const files = listFiles(ROOT);
  assert.ok(files.includes(path.join(ROOT, "manifest.json")));
  const offenders = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    if (hasCjk(rel)) offenders.push(rel);
    fs.readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (hasCjk(line)) offenders.push(`${rel}:${index + 1}`);
      });
  }
  assert.deepEqual(offenders, [], "CJK characters found");
});

test("CJK check detects literal and escaped characters", () => {
  assert.equal(hasCjk(String.fromCodePoint(0x7533)), true);
  assert.equal(hasCjk("\\" + "u7533"), true);
  assert.equal(hasCjk("&#" + "30003;"), true);
  assert.equal(hasCjk("Applications — saved · done…"), false);
});
