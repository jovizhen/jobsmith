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
    if (name === "history") renderHistory();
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
  });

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
