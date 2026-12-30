(function () {
  const isSidePanel = new URLSearchParams(location.search).get("side") === "1";
  const drafts = Hirember.createDrafts();
  const noteDrafts = new Map();
  const state = {
    tabId: null,
    windowId: null,
    job: null,
    key: null,
    base: Hirember.pickFormFields(null),
    status: "",
    notice: "",
    selectedId: null,
    selectedNotes: "",
    view: "current",
    granted: false,
    reviewing: false,
    loadSeq: 0,
  };

  const $ = (id) => document.getElementById(id);

  function showTab(name) {
    stashNotes();
    state.view = name;
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.tab === name);
    });
    $("tab-current").classList.toggle("hidden", name !== "current");
    $("tab-history").classList.toggle("hidden", name !== "history");
    $("tab-bookmarks").classList.toggle("hidden", name !== "bookmarks");
    if (name === "history") renderHistory();
    if (name === "bookmarks") renderBookmarks();
  }

  function setBookmarkButton(bookmarked) {
    $("save-later").textContent = bookmarked ? "Remove bookmark" : "Save for later";
    $("save-later").dataset.bookmarked = bookmarked ? "1" : "0";
  }

  function fillForm(values) {
    for (const field of Hirember.FORM_FIELDS) {
      const value = (values && values[field]) || "";
      if ($(field).value !== value) $(field).value = value;
    }
  }

  function readForm() {
    const values = {};
    for (const field of Hirember.FORM_FIELDS) values[field] = $(field).value;
    return values;
  }

  function stashForm() {
    if (state.key !== null) drafts.stash(state.key, state.base, readForm());
  }

  function stashNotes() {
    if (!state.selectedId) return;
    const value = $("detail-notes").value;
    if (value !== state.selectedNotes) noteDrafts.set(state.selectedId, value);
    else noteDrafts.delete(state.selectedId);
  }

  function setStatus(text) {
    $("page-status").textContent = text;
  }

  function setNotice(text) {
    state.notice = text;
    setStatus(text);
  }

  function showPage(tabId, key, job, status) {
    stashForm();
    if (key !== state.key) state.notice = "";
    state.tabId = tabId;
    state.key = key;
    state.job = job;
    state.base = Hirember.pickFormFields(job);
    state.status = status;
    fillForm(drafts.resolve(key, state.base));
    const restored = drafts.has(key) ? " Your unsaved edits were kept." : "";
    setStatus(state.notice || status + restored);
  }

  function setDuplicate(duplicate) {
    const box = $("duplicate-box");
    if (!duplicate) {
      box.classList.add("hidden");
      box.textContent = "";
      return;
    }
    const record = duplicate.match;
    const date = record.applicationDate || (record.appliedAt || "").slice(0, 10);
    if (duplicate.level === "strong") {
      box.textContent =
        "Already applied: this URL matches a saved record" +
        (date ? " from " + date : "") +
        ".";
    } else {
      box.textContent =
        "Possible duplicate: company and title look similar to " +
        (record.company || "a saved job") +
        (record.jobTitle ? " — " + record.jobTitle : "") +
        (date ? " (" + date + ")" : "") +
        ".";
    }
    box.classList.remove("hidden");
  }

  async function activeTab() {
    const query = { active: true };
    if (state.windowId !== null) query.windowId = state.windowId;
    else query.currentWindow = true;
    const tabs = await chrome.tabs.query(query);
    return tabs[0] || null;
  }

  async function loadCurrentPage() {
    if (!state.granted) return;
    const seq = ++state.loadSeq;
    const stale = () => seq !== state.loadSeq || !state.granted;
    const tab = await activeTab();
    if (stale()) return;
    const tabId = (tab && tab.id) || null;
    const unavailable = (message) => {
      showPage(tabId, "tab:" + tabId, null, message);
      setDuplicate(null);
      setBookmarkButton(false);
    };
    if (!tabId) {
      unavailable("No active tab.");
      return;
    }
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: "HIREMBER_GET_PAGE",
      });
      if (stale()) return;
      if (!response || !response.ok) {
        unavailable("Could not read this page. Open a job posting and try again.");
        return;
      }
      const job = response.job;
      const applications = await Hirember.getApplications();
      if (stale()) return;
      const status = job.isJobPage
        ? "Extracted from this page (" + (job.source || "generic") + ")."
        : "This does not look like a job page. You can still fill the fields and mark applied.";
      const keepWarning = state.notice && Hirember.normalizeUrl(job.url) === state.key;
      showPage(tabId, Hirember.normalizeUrl(job.url), job, status);
      if (!keepWarning) setDuplicate(Hirember.findDuplicate(job, applications));
      setBookmarkButton(Boolean(response.bookmarked));
    } catch (_err) {
      if (stale()) return;
      unavailable(
        "Open a regular http(s) job page, or reload this tab if it was open before Hirember was installed."
      );
    }
  }

  let refreshTimer = 0;
  function scheduleRefresh(delay) {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => loadCurrentPage().catch(() => {}), delay || 150);
  }

  function rescanPage(justSaved) {
    // Only touch the page the form was loaded from.
    if (!state.tabId || !state.job) return;
    chrome.tabs
      .sendMessage(state.tabId, { type: "HIREMBER_RESCAN", justSaved })
      .catch(() => {});
  }

  async function renderHistory() {
    const applications = await Hirember.getApplications();
    const list = $("history-list");
    const detail = $("history-detail");
    state.selectedId = null;
    detail.classList.add("hidden");
    list.classList.remove("hidden");
    if (!applications.length) {
      list.innerHTML = '<p class="empty">No applications saved yet.</p>';
      return;
    }
    list.innerHTML = "";
    applications.forEach((record) => {
      const button = document.createElement("button");
      button.className = "history-item";
      button.type = "button";
      button.innerHTML =
        "<strong>" +
        escapeHtml(record.company || "Unknown company") +
        "</strong>" +
        "<span>" +
        escapeHtml(record.jobTitle || "Untitled role") +
        "</span>" +
        "<span>" +
        escapeHtml(record.applicationDate || "") +
        (record.resumeFilename
          ? " · " + escapeHtml(record.resumeFilename)
          : " · No resume filename") +
        "</span>";
      button.addEventListener("click", () => showDetail(record));
      list.appendChild(button);
    });
  }

  function showDetail(record) {
    state.selectedId = record.id;
    $("history-list").classList.add("hidden");
    $("history-detail").classList.remove("hidden");
    $("detail-fields").innerHTML =
      field("Company", record.company) +
      field("Job title", record.jobTitle) +
      field("Date", record.applicationDate);
    const actions = $("detail-actions");
    const canOpen = /^https?:\/\//i.test(record.url || "");
    actions.textContent = "";
    if (canOpen) actions.appendChild(openJobLink(record.url));
    actions.classList.toggle("hidden", !canOpen);
    $("detail-extra").innerHTML =
      field("Resume", record.resumeFilename || "—") +
      field("JD summary", record.jdSummary || "—");
    state.selectedNotes = record.notes || "";
    $("detail-notes").value = noteDrafts.has(record.id)
      ? noteDrafts.get(record.id)
      : state.selectedNotes;
  }

  function openJobLink(url) {
    const link = document.createElement("a");
    link.className = "open-job";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open job";
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (url) chrome.tabs.create({ url });
    });
    return link;
  }

  function field(label, value) {
    return (
      "<div><dt>" +
      escapeHtml(label) +
      "</dt><dd>" +
      escapeHtml(value || "—") +
      "</dd></div>"
    );
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => showTab(tab.dataset.tab));
  });

  $("job-form").addEventListener("input", () => {
    state.notice = "";
  });

  $("job-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.granted) return;
    const key = state.key;
    const submitted = readForm();
    const draft = {
      url: $("url").value,
      company: $("company").value,
      jobTitle: $("jobTitle").value,
    };
    const priorApplications = await Hirember.getApplications();
    const priorDuplicate = Hirember.findDuplicate(draft, priorApplications);
    const record = await Hirember.upsertApplication({
      company: draft.company,
      jobTitle: draft.jobTitle,
      url: draft.url,
      jdSummary: $("jdSummary").value,
      resumeFilename: $("resumeFilename").value,
      notes: $("notes").value,
    });
    drafts.markSaved(key, submitted);
    if (key !== state.key) return;
    setNotice(
      "Saved " + (record.company || "application") + " on " + record.applicationDate + "."
    );
    rescanPage(true);
    // Only warn when a match already existed before this click. The row just
    // written for the current page is not a duplicate of itself.
    setDuplicate(priorDuplicate);
    const bookmarks = await Hirember.getBookmarks();
    setBookmarkButton(Boolean(Hirember.findBookmark(draft, bookmarks)));
  });

  async function renderBookmarks() {
    const bookmarks = await Hirember.getBookmarks();
    const applications = await Hirember.getApplications();
    const list = $("bookmark-list");
    if (!bookmarks.length) {
      list.innerHTML = '<p class="empty">No jobs saved for later.</p>';
      return;
    }
    list.innerHTML = "";
    bookmarks.forEach((record) => {
      const applied = Hirember.findDuplicate(
        { url: record.url, company: record.company, jobTitle: record.jobTitle },
        applications
      );
      const item = document.createElement("div");
      item.className = "bookmark-item";
      const appliedLabel =
        applied && applied.level === "strong"
          ? "Applied"
          : applied && applied.level === "medium"
            ? "Possible applied match"
            : "Not applied yet";
      item.innerHTML =
        "<strong>" +
        escapeHtml(record.company || "Unknown company") +
        "</strong>" +
        "<span>" +
        escapeHtml(record.jobTitle || "Untitled role") +
        "</span>" +
        "<span>" +
        escapeHtml(record.savedDate || "") +
        " · " +
        escapeHtml(appliedLabel) +
        "</span>";
      const actions = document.createElement("div");
      actions.className = "bookmark-actions";
      const link = openJobLink(record.url);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", async () => {
        await Hirember.removeBookmark(record.id);
        renderBookmarks();
        if (state.key && record.normalizedUrl === state.key) setBookmarkButton(false);
      });
      actions.appendChild(link);
      actions.appendChild(remove);
      item.appendChild(actions);
      list.appendChild(item);
    });
  }

  $("save-later").addEventListener("click", async () => {
    if (!state.granted) return;
    const draft = {
      company: $("company").value,
      jobTitle: $("jobTitle").value,
      url: $("url").value,
      jdSummary: $("jdSummary").value,
    };
    if ($("save-later").dataset.bookmarked === "1") {
      await Hirember.removeBookmark(draft.url);
      setBookmarkButton(false);
      setNotice("Bookmark removed.");
    } else {
      await Hirember.upsertBookmark(draft);
      setBookmarkButton(true);
      setNotice("Saved for later. This does not mark the job as applied.");
    }
    rescanPage(false);
  });

  $("open-side").addEventListener("click", async () => {
    const win = await chrome.windows.getCurrent();
    if (chrome.sidePanel && chrome.sidePanel.open) {
      await chrome.sidePanel.open({ windowId: win.id });
    }
  });

  if (isSidePanel) document.body.classList.add("side-panel");

  $("back-to-list").addEventListener("click", () => {
    stashNotes();
    renderHistory();
  });
  $("save-notes").addEventListener("click", async () => {
    if (!state.selectedId) return;
    const id = state.selectedId;
    const notes = $("detail-notes").value;
    const updated = await Hirember.updateApplication(id, { notes });
    if (updated) {
      noteDrafts.delete(id);
      if (state.selectedId === id) state.selectedNotes = notes;
      $("save-notes").textContent = "Saved";
    }
    window.setTimeout(() => {
      $("save-notes").textContent = "Save notes";
    }, 1000);
  });

  function showConsent(message) {
    $("app").classList.add("hidden");
    $("open-side").classList.add("hidden");
    $("open-privacy").classList.add("hidden");
    $("consent-root").classList.remove("hidden");
    const status = Hirember.renderConsent($("consent-root"), {
      granted: state.granted,
      onAgree: () => {
        state.reviewing = false;
        applyConsent(true);
      },
      onDecline: (text) => {
        state.reviewing = false;
        applyConsent(false, text);
      },
    });
    status.textContent = message || "";
  }

  function applyConsent(granted, message) {
    state.granted = granted;
    if (!granted) {
      state.loadSeq++;
      drafts.clearAll();
      noteDrafts.clear();
      state.key = null;
      state.job = null;
      state.tabId = null;
      state.selectedId = null;
      state.notice = "";
      fillForm(null);
      setDuplicate(null);
      showConsent(message);
      return;
    }
    if (state.reviewing) return;
    $("consent-root").classList.add("hidden");
    $("consent-root").textContent = "";
    $("app").classList.remove("hidden");
    $("open-side").classList.toggle("hidden", isSidePanel);
    $("open-privacy").classList.remove("hidden");
    loadCurrentPage().catch(() => {});
  }

  $("open-privacy").addEventListener("click", () => {
    stashForm();
    stashNotes();
    state.reviewing = true;
    showConsent();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[Hirember.CONSENT_KEY]) {
      const granted = Hirember.isConsentGranted(changes[Hirember.CONSENT_KEY].newValue);
      if (granted !== state.granted) {
        state.reviewing = false;
        applyConsent(granted);
      }
      return;
    }
    if (!state.granted || !(changes.applications || changes.bookmarks)) return;
    if (changes.applications && state.view === "history" && !state.selectedId) renderHistory();
    if (state.view === "bookmarks") renderBookmarks();
    scheduleRefresh(300);
  });

  if (isSidePanel) {
    chrome.tabs.onActivated.addListener((info) => {
      if (state.windowId === null || info.windowId === state.windowId) scheduleRefresh(50);
    });
    chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
      if (!tab.active || (state.windowId !== null && tab.windowId !== state.windowId)) return;
      if (info.status === "complete" || info.url) scheduleRefresh(50);
    });
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (!message || message.type !== "HIREMBER_PAGE_CHANGED") return;
      if (sender.tab && sender.tab.active &&
          (state.windowId === null || sender.tab.windowId === state.windowId)) {
        scheduleRefresh(50);
      }
    });
  }

  (async () => {
    if (isSidePanel) state.windowId = (await chrome.windows.getCurrent()).id;
    applyConsent(await Hirember.hasConsent());
  })();
})();
