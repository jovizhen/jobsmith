(function (root) {
  const FORM_FIELDS = ["company", "jobTitle", "url", "jdSummary", "resumeFilename", "notes"];

  function pick(source) {
    const out = {};
    for (const field of FORM_FIELDS) out[field] = String((source && source[field]) || "");
    return out;
  }

  // Keeps unsaved form edits per page while the side panel follows the user.
  function createDrafts() {
    const drafts = new Map();
    const saved = new Map();

    return {
      // Remember only the fields the user changed from what was extracted.
      stash(key, base, values) {
        const edits = {};
        base = Object.assign(pick(base), saved.get(key) || {});
        for (const field of FORM_FIELDS) {
          const value = String((values && values[field]) || "");
          if (value !== String((base && base[field]) || "")) edits[field] = value;
        }
        if (Object.keys(edits).length) drafts.set(key, edits);
        else drafts.delete(key);
        return this.has(key);
      },
      resolve(key, base) {
        return Object.assign(pick(base), saved.get(key) || {}, drafts.get(key) || {});
      },
      has(key) {
        return drafts.has(key);
      },
      // After a save, keep showing the saved values without calling them edits.
      markSaved(key, values) {
        drafts.delete(key);
        saved.set(key, pick(values));
      },
      clearAll() {
        drafts.clear();
        saved.clear();
      },
    };
  }

  const api = { FORM_FIELDS, createDrafts, pickFormFields: pick };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Hirember = Object.assign(root.Hirember || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
