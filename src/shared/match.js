(function (root) {
  const urlApi =
    (typeof module !== "undefined" && module.exports && require("./url.js")) ||
    root.Jobsmith;
  const textApi =
    (typeof module !== "undefined" && module.exports && require("./text.js")) ||
    root.Jobsmith;

  function findDuplicate(job, applications) {
    const list = Array.isArray(applications) ? applications : [];
    const normalizedUrl = urlApi.normalizeUrl(job && job.url);
    if (normalizedUrl) {
      const exact = list.find(
        (item) =>
          (item.normalizedUrl || urlApi.normalizeUrl(item.url)) === normalizedUrl
      );
      if (exact) return { level: "strong", reason: "url", match: exact };
    }

    const company = job && job.company;
    const title = job && (job.jobTitle || job.title);
    if (!company || !title) return null;

    const similar = list.find(
      (item) =>
        textApi.isHighlySimilar(company, item.company, "company") &&
        textApi.isHighlySimilar(title, item.jobTitle, "title")
    );
    if (similar) return { level: "medium", reason: "company_title", match: similar };
    return null;
  }

  const api = { findDuplicate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Jobsmith = Object.assign(root.Jobsmith || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
