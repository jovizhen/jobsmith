(function (root) {
  const STORAGE_KEY = "applications";
  const BOOKMARKS_KEY = "bookmarks";
  const CONSENT_KEY = "consent";
  // Raise this when data practices change so users are asked again.
  const CONSENT_VERSION = 1;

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

  function isConsentGranted(value) {
    return Boolean(value && value.granted === true && value.version === CONSENT_VERSION);
  }

  async function hasConsent() {
    const store = getChromeStorage();
    if (!store) return false;
    const data = await store.get(CONSENT_KEY);
    return isConsentGranted(data[CONSENT_KEY]);
  }

  async function setConsent(granted) {
    const store = getChromeStorage();
    if (!store) throw new Error("chrome.storage.local is unavailable");
    const value = granted
      ? { granted: true, version: CONSENT_VERSION, grantedAt: new Date().toISOString() }
      : { granted: false, version: CONSENT_VERSION };
    await store.set({ [CONSENT_KEY]: value });
    return isConsentGranted(value);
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

  async function getBookmarks() {
    const store = getChromeStorage();
    if (!store) return [];
    const data = await store.get(BOOKMARKS_KEY);
    return Array.isArray(data[BOOKMARKS_KEY]) ? data[BOOKMARKS_KEY] : [];
  }

  async function setBookmarks(bookmarks) {
    const store = getChromeStorage();
    if (!store) throw new Error("chrome.storage.local is unavailable");
    await store.set({ [BOOKMARKS_KEY]: bookmarks });
    return bookmarks;
  }

  function buildRecord(input) {
    const appliedAt = input.appliedAt || new Date().toISOString();
    const url = input.url || "";
    const normalizeUrl =
      (root.Hirember && root.Hirember.normalizeUrl) ||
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

  function buildBookmark(input) {
    const savedAt = input.savedAt || new Date().toISOString();
    const url = input.url || "";
    const normalizeUrl =
      (root.Hirember && root.Hirember.normalizeUrl) ||
      ((value) => value);
    return {
      id: input.id || makeId(),
      company: String(input.company || "").trim(),
      jobTitle: String(input.jobTitle || input.title || "").trim(),
      savedAt,
      savedDate: input.savedDate || todayDate(savedAt),
      url,
      normalizedUrl: input.normalizedUrl || normalizeUrl(url),
      jdSummary: String(input.jdSummary || "").trim(),
    };
  }

  function findBookmark(job, bookmarks) {
    const list = Array.isArray(bookmarks) ? bookmarks : [];
    const normalizeUrl =
      (root.Hirember && root.Hirember.normalizeUrl) ||
      ((value) => value);
    const normalizedUrl = normalizeUrl(job && job.url);
    if (!normalizedUrl) return null;
    return (
      list.find(
        (item) =>
          (item.normalizedUrl || normalizeUrl(item.url)) === normalizedUrl
      ) || null
    );
  }

  async function upsertBookmark(input) {
    const bookmarks = await getBookmarks();
    const record = buildBookmark(input);
    const index = bookmarks.findIndex(
      (item) =>
        item.id === record.id ||
        (record.normalizedUrl && item.normalizedUrl === record.normalizedUrl)
    );
    if (index >= 0) {
      bookmarks[index] = {
        ...bookmarks[index],
        company: record.company || bookmarks[index].company,
        jobTitle: record.jobTitle || bookmarks[index].jobTitle,
        url: record.url || bookmarks[index].url,
        normalizedUrl: record.normalizedUrl || bookmarks[index].normalizedUrl,
        jdSummary: record.jdSummary || bookmarks[index].jdSummary,
      };
      await setBookmarks(bookmarks);
      return bookmarks[index];
    }
    bookmarks.unshift(record);
    await setBookmarks(bookmarks);
    return record;
  }

  async function removeBookmark(idOrUrl) {
    const bookmarks = await getBookmarks();
    const normalizeUrl =
      (root.Hirember && root.Hirember.normalizeUrl) ||
      ((value) => value);
    const normalized = normalizeUrl(idOrUrl);
    const next = bookmarks.filter(
      (item) => item.id !== idOrUrl && item.normalizedUrl !== normalized
    );
    await setBookmarks(next);
    return next;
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
    CONSENT_KEY,
    CONSENT_VERSION,
    isConsentGranted,
    hasConsent,
    setConsent,
    BOOKMARKS_KEY,
    getApplications,
    setApplications,
    getBookmarks,
    setBookmarks,
    upsertApplication,
    upsertBookmark,
    removeBookmark,
    findBookmark,
    updateApplication,
    buildRecord,
    buildBookmark,
    todayDate,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Hirember = Object.assign(root.Hirember || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
