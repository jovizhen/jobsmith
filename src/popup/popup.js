(function () {
  const state = {
    tabId: null,
    job: null,
    selectedId: null,
  };

  const $ = (id) => document.getElementById(id);

  function showTab(name) {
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

  function fillForm(job) {
    $("company").value = (job && job.company) || "";
    $("jobTitle").value = (job && job.jobTitle) || "";
    $("url").value = (job && job.url) || "";
    $("jdSummary").value = (job && job.jdSummary) || "";
    $("resumeFilename").value = (job && job.resumeFilename) || "";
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
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0] || null;
  }

  async function loadCurrentPage() {
    const tab = await activeTab();
    state.tabId = tab && tab.id;
    if (!tab || !tab.id) {
      $("page-status").textContent = "No active tab.";
      return;
    }
    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "JOBSMITH_GET_PAGE",
      });
      if (!response || !response.ok) {
        $("page-status").textContent =
          "Could not read this page. Open a job posting and try again.";
        return;
      }
      state.job = response.job;
      if (!response.job.isJobPage) {
        $("page-status").textContent =
          "This does not look like a job page. You can still fill the fields and mark applied.";
      } else {
        $("page-status").textContent =
          "Extracted from this page (" + (response.job.source || "generic") + ").";
      }
      fillForm(response.job);
      const applications = await Jobsmith.getApplications();
      setDuplicate(Jobsmith.findDuplicate(response.job, applications));
      setBookmarkButton(Boolean(response.bookmarked));
    } catch (_err) {
      $("page-status").textContent =
        "Open a regular http(s) job page. Chrome internal pages cannot be scanned.";
    }
  }

  async function renderHistory() {
    const applications = await Jobsmith.getApplications();
    const list = $("history-list");
    const detail = $("history-detail");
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
      field("Date", record.applicationDate) +
      field("URL", record.url) +
      field("Resume", record.resumeFilename || "—") +
      field("JD summary", record.jdSummary || "—");
    $("detail-notes").value = record.notes || "";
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

  $("job-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const draft = {
      url: $("url").value,
      company: $("company").value,
      jobTitle: $("jobTitle").value,
    };
    const priorApplications = await Jobsmith.getApplications();
    const priorDuplicate = Jobsmith.findDuplicate(draft, priorApplications);
    const record = await Jobsmith.upsertApplication({
      company: draft.company,
      jobTitle: draft.jobTitle,
      url: draft.url,
      jdSummary: $("jdSummary").value,
      resumeFilename: $("resumeFilename").value,
      notes: $("notes").value,
    });
    $("page-status").textContent =
      "Saved " + (record.company || "application") + " on " + record.applicationDate + ".";
    if (state.tabId) {
      chrome.tabs
        .sendMessage(state.tabId, { type: "JOBSMITH_RESCAN", justSaved: true })
        .catch(() => {});
    }
    // Only warn when a match already existed before this click. The row just
    // written for the current page is not a duplicate of itself.
    setDuplicate(priorDuplicate);
    const bookmarks = await Jobsmith.getBookmarks();
    setBookmarkButton(Boolean(Jobsmith.findBookmark(draft, bookmarks)));
  });

  async function renderBookmarks() {
    const bookmarks = await Jobsmith.getBookmarks();
    const applications = await Jobsmith.getApplications();
    const list = $("bookmark-list");
    if (!bookmarks.length) {
      list.innerHTML = '<p class="empty">No jobs saved for later.</p>';
      return;
    }
    list.innerHTML = "";
    bookmarks.forEach((record) => {
      const applied = Jobsmith.findDuplicate(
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
      const link = document.createElement("a");
      link.className = "open-job";
      link.href = record.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open job";
      link.addEventListener("click", (event) => {
        event.preventDefault();
        if (record.url) chrome.tabs.create({ url: record.url });
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", async () => {
        await Jobsmith.removeBookmark(record.id);
        renderBookmarks();
        setBookmarkButton(false);
      });
      actions.appendChild(link);
      actions.appendChild(remove);
      item.appendChild(actions);
      list.appendChild(item);
    });
  }

  $("save-later").addEventListener("click", async () => {
    const draft = {
      company: $("company").value,
      jobTitle: $("jobTitle").value,
      url: $("url").value,
      jdSummary: $("jdSummary").value,
    };
    if ($("save-later").dataset.bookmarked === "1") {
      await Jobsmith.removeBookmark(draft.url);
      setBookmarkButton(false);
      $("page-status").textContent = "Bookmark removed.";
    } else {
      await Jobsmith.upsertBookmark(draft);
      setBookmarkButton(true);
      $("page-status").textContent =
        "Saved for later. This does not mark the job as applied.";
    }
    if (state.tabId) {
      chrome.tabs.sendMessage(state.tabId, { type: "JOBSMITH_RESCAN" }).catch(() => {});
    }
  });

  $("open-side").addEventListener("click", async () => {
    const win = await chrome.windows.getCurrent();
    if (chrome.sidePanel && chrome.sidePanel.open) {
      await chrome.sidePanel.open({ windowId: win.id });
    }
  });

  if (new URLSearchParams(location.search).get("side") === "1") {
    document.body.classList.add("side-panel");
    $("open-side").classList.add("hidden");
  }

  $("back-to-list").addEventListener("click", () => renderHistory());
  $("save-notes").addEventListener("click", async () => {
    if (!state.selectedId) return;
    const updated = await Jobsmith.updateApplication(state.selectedId, {
      notes: $("detail-notes").value,
    });
    if (updated) $("save-notes").textContent = "Saved";
    window.setTimeout(() => {
      $("save-notes").textContent = "Save notes";
    }, 1000);
  });

  loadCurrentPage();
})();
