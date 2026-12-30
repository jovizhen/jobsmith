(function (root) {
  const COMPANY_SUFFIXES =
    /\b(incorporated|inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|pvt|pte|sa|ag)\b/g;
  const TITLE_ABBREV = {
    sr: "senior",
    jr: "junior",
    mgr: "manager",
    eng: "engineer",
    swe: "software engineer",
  };

  // Both company AND title must pass. A field is highly similar when any of:
  // 1. Normalized strings are equal
  // 2. Token Jaccard overlap >= 0.75
  // 3. Levenshtein similarity >= 0.85
  // 4. One normalized string contains the other, shorter length >= 4,
  //    and shorter/longer >= 0.6
  const JACCARD_THRESHOLD = 0.75;
  const LEVENSHTEIN_THRESHOLD = 0.85;
  const CONTAIN_RATIO = 0.6;

  function stripDiacritics(value) {
    return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  }

  function normalizeText(value, options) {
    const opts = options || {};
    let text = stripDiacritics(String(value || "").toLowerCase());
    text = text.replace(/[^a-z0-9\s]/g, " ");
    text = text.replace(/\s+/g, " ").trim();
    if (opts.kind === "company") {
      text = text.replace(COMPANY_SUFFIXES, " ").replace(/\s+/g, " ").trim();
    }
    if (opts.kind === "title") {
      text = text
        .split(" ")
        .map((token) => TITLE_ABBREV[token] || token)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    }
    return text;
  }

  function tokens(value, kind) {
    return new Set(
      normalizeText(value, { kind })
        .split(" ")
        .filter(Boolean)
    );
  }

  function jaccard(a, b, kind) {
    const left = tokens(a, kind);
    const right = tokens(b, kind);
    if (!left.size && !right.size) return 1;
    if (!left.size || !right.size) return 0;
    let intersection = 0;
    for (const token of left) {
      if (right.has(token)) intersection += 1;
    }
    return intersection / (left.size + right.size - intersection);
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const prev = new Array(b.length + 1);
    const curr = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j += 1) prev[j] = j;
    for (let i = 1; i <= a.length; i += 1) {
      curr[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
    }
    return prev[b.length];
  }

  function levenshteinSimilarity(a, b, kind) {
    const left = normalizeText(a, { kind });
    const right = normalizeText(b, { kind });
    if (!left && !right) return 1;
    if (!left || !right) return 0;
    const distance = levenshtein(left, right);
    return 1 - distance / Math.max(left.length, right.length);
  }

  function isHighlySimilar(a, b, kind) {
    const left = normalizeText(a, { kind });
    const right = normalizeText(b, { kind });
    if (!left || !right) return false;
    if (left === right) return true;
    if (jaccard(a, b, kind) >= JACCARD_THRESHOLD) return true;
    if (levenshteinSimilarity(a, b, kind) >= LEVENSHTEIN_THRESHOLD) return true;
    const shorter = left.length <= right.length ? left : right;
    const longer = left.length <= right.length ? right : left;
    if (
      shorter.length >= 4 &&
      longer.includes(shorter) &&
      shorter.length / longer.length >= CONTAIN_RATIO
    ) {
      return true;
    }
    return false;
  }

  function summarize(text, maxLen) {
    const limit = maxLen || 250;
    const clean = String(text || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\s+/g, " ")
      .trim();
    if (clean.length <= limit) return clean;
    const sliced = clean.slice(0, limit);
    const lastSpace = sliced.lastIndexOf(" ");
    const clipped = lastSpace >= 200 ? sliced.slice(0, lastSpace) : sliced;
    return clipped.trim() + "…";
  }

  const api = {
    normalizeText,
    jaccard,
    levenshtein,
    levenshteinSimilarity,
    isHighlySimilar,
    summarize,
    JACCARD_THRESHOLD,
    LEVENSHTEIN_THRESHOLD,
    CONTAIN_RATIO,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Jobsmith = Object.assign(root.Jobsmith || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
