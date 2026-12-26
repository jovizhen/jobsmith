(function (root) {
  const TRACKING_PARAMS = new Set([
    "fbclid",
    "gclid",
    "dclid",
    "msclkid",
    "mc_cid",
    "mc_eid",
    "igshid",
    "si",
    "ref",
    "referrer",
    "source",
    "src",
    "refid",
    "trackingid",
    "trk",
    "trkinfo",
    "originalsubdomain",
    "lipi",
    "midtoken",
    "midsig",
    "eid",
    "otp",
    "recommendedflavor",
    "original_referer",
  ]);

  function normalizeUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    try {
      const url = new URL(raw);
      url.hash = "";
      const keys = Array.from(url.searchParams.keys());
      for (const key of keys) {
        const lower = key.toLowerCase();
        if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
          url.searchParams.delete(key);
        }
      }
      const kept = Array.from(url.searchParams.entries()).sort(([a], [b]) =>
        a.localeCompare(b)
      );
      url.search = "";
      for (const [key, value] of kept) {
        url.searchParams.append(key, value);
      }
      if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
        url.pathname = url.pathname.replace(/\/+$/, "");
      }
      return url.toString();
    } catch (_err) {
      return String(raw).trim();
    }
  }

  const api = { normalizeUrl, TRACKING_PARAMS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Jobsmith = Object.assign(root.Jobsmith || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
