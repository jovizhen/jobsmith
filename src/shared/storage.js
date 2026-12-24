(function (root) {
  const STORAGE_KEY = "applications";

  function makeId() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      return root.crypto.randomUUID();
    }
    return "app-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  function todayDate(iso) {
    const date = iso ? new Date(iso) : new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }

  function getChromeStorage() {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  async function getApplications() {
    const store = getChromeStorage();
    if (!store) return [];
    const data = await store.get(STORAGE_KEY);
    return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  }

  async function setApplications(applications) {
    const store = getChromeStorage();
    if (!store) throw new Error("chrome.storage.local is unavailable");
    await store.set({ [STORAGE_KEY]: applications });
    return applications;
  }

  function buildRecord(input) {
    const appliedAt = input.appliedAt || new Date().toISOString();
    const url = input.url || "";
    const normalizeUrl =
      (root.Jobsmith && root.Jobsmith.normalizeUrl) ||
      ((value) => value);
    return {
      id: input.id || makeId(),
      company: String(input.company || "").trim(),
      jobTitle: String(input.jobTitle || input.title || "").trim(),
      appliedAt,
      applicationDate: input.applicationDate || todayDate(appliedAt),
      url,
      normalizedUrl: input.normalizedUrl || normalizeUrl(url),
      jdSummary: String(input.jdSummary || "").trim(),
      resumeFilename: String(input.resumeFilename || "").trim(),
      notes: String(input.notes || ""),
    };
  }

  async function upsertApplication(input) {
    const applications = await getApplications();
    const record = buildRecord(input);
    const index = applications.findIndex(
      (item) =>
        item.id === record.id ||
        (record.normalizedUrl && item.normalizedUrl === record.normalizedUrl)
    );
    if (index >= 0) {
      const existing = applications[index];
      applications[index] = {
        ...existing,
        company: record.company || existing.company,
        jobTitle: record.jobTitle || existing.jobTitle,
        url: record.url || existing.url,
        normalizedUrl: record.normalizedUrl || existing.normalizedUrl,
        jdSummary: record.jdSummary || existing.jdSummary,
        resumeFilename: record.resumeFilename || existing.resumeFilename,
        notes: input.notes != null ? record.notes : existing.notes,
      };
      await setApplications(applications);
      return applications[index];
    }
    applications.unshift(record);
    await setApplications(applications);
    return record;
  }

  async function updateApplication(id, patch) {
    const applications = await getApplications();
    const index = applications.findIndex((item) => item.id === id);
    if (index < 0) return null;
    applications[index] = {
      ...applications[index],
      ...patch,
      id: applications[index].id,
    };
    await setApplications(applications);
    return applications[index];
  }

  const api = {
    STORAGE_KEY,
    getApplications,
    setApplications,
    upsertApplication,
    updateApplication,
    buildRecord,
    todayDate,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Jobsmith = Object.assign(root.Jobsmith || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
