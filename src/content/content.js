(function () {
  const DISMISS_PREFIX = "jobsmith-dismiss:";
  let lastUrl = "";
  let lastResume = "";
  let lastSignature = "";
  let justSavedNormalizedUrl = "";
  let scanTimer = 0;
  let active = false;
  let observer = null;
  let announced = "";

  function dismissed(key) {
    try {
      return sessionStorage.getItem(DISMISS_PREFIX + key) === "1";
    } catch (_err) {
      return false;
    }
  }

  function dismiss(key) {
    try {
      sessionStorage.setItem(DISMISS_PREFIX + key, "1");
    } catch (_err) {
      // Ignore private-mode storage failures.
    }
  }

  function removeUi(selector) {
    document.querySelectorAll(selector).forEach((node) => node.remove());
    if (!document.querySelector(".jobsmith-banner")) {
      document.documentElement.classList.remove("jobsmith-has-banner");
    }
  }

  function showSavedConfirmation(record) {
    removeUi(".jobsmith-saved");
    const card = document.createElement("div");
    card.className = "jobsmith-saved";
    card.setAttribute("role", "status");
    card.innerHTML =
      "<strong>Saved to application history.</strong>" +
      '<p class="jobsmith-muted">' +
      escapeHtml(record.company || "This job") +
      (record.jobTitle ? " — " + escapeHtml(record.jobTitle) : "") +
      " was marked applied.</p>";
    document.documentElement.appendChild(card);
  }

  function clearDuplicateUi() {
    removeUi(".jobsmith-banner, .jobsmith-toast");
  }

  function formatDate(record) {
    return record.applicationDate || (record.appliedAt || "").slice(0, 10);
  }

  function showBanner(record) {
    if (dismissed("url:" + record.normalizedUrl)) return;
    removeUi(".jobsmith-banner");
    const banner = document.createElement("div");
    banner.className = "jobsmith-banner";
    banner.setAttribute("role", "status");
    banner.innerHTML =
      "<div><strong>Already applied.</strong> This URL matches a saved application" +
      (record.company ? " for " + escapeHtml(record.company) : "") +
      (record.jobTitle ? " — " + escapeHtml(record.jobTitle) : "") +
      (formatDate(record) ? " on " + escapeHtml(formatDate(record)) : "") +
      ".</div>";
    const close = document.createElement("button");
    close.className = "jobsmith-close";
    close.type = "button";
    close.setAttribute("aria-label", "Dismiss");
    close.textContent = "×";
    close.addEventListener("click", () => {
      dismiss("url:" + record.normalizedUrl);
      banner.remove();
      document.documentElement.classList.remove("jobsmith-has-banner");
    });
    banner.appendChild(close);
    document.documentElement.classList.add("jobsmith-has-banner");
    document.documentElement.appendChild(banner);
  }

  function showToast(job, record) {
    const key = "similar:" + Jobsmith.normalizeUrl(job.url);
    if (dismissed(key)) return;
    removeUi(".jobsmith-toast");
    const toast = document.createElement("div");
    toast.className = "jobsmith-toast";
    toast.setAttribute("role", "status");
    toast.innerHTML =
      "<h2>Possible duplicate application</h2>" +
      '<p class="jobsmith-muted">Company and title look similar to a job you marked applied' +
      (record.company ? ": " + escapeHtml(record.company) : "") +
      (record.jobTitle ? " — " + escapeHtml(record.jobTitle) : "") +
      (formatDate(record) ? " (" + escapeHtml(formatDate(record)) + ")" : "") +
      ".</p>";
    const actions = document.createElement("div");
    actions.className = "jobsmith-actions";
    const close = document.createElement("button");
    close.className = "jobsmith-btn secondary";
    close.type = "button";
    close.textContent = "Dismiss";
    close.addEventListener("click", () => {
      dismiss(key);
      toast.remove();
    });
    actions.appendChild(close);
    toast.appendChild(actions);
    document.documentElement.appendChild(toast);
  }

  function showRecordCard(job, alreadyApplied, bookmarked) {
    removeUi(".jobsmith-card");
    const cardKey = "card:" + Jobsmith.normalizeUrl(location.href);
    if (dismissed(cardKey)) return;
    const card = document.createElement("div");
    card.className = "jobsmith-card";
    card.innerHTML =
      "<h2>Jobsmith</h2>" +
      '<p class="jobsmith-muted">' +
      escapeHtml(job.jobTitle || "Untitled role") +
      " · " +
      escapeHtml(job.company || "Unknown company") +
      (bookmarked ? " · Saved for later" : "") +
      "</p>";
    const actions = document.createElement("div");
    actions.className = "jobsmith-actions";
    if (!alreadyApplied) {
      const mark = document.createElement("button");
      mark.className = "jobsmith-btn";
      mark.type = "button";
      mark.textContent = "Mark as applied";
      mark.addEventListener("click", async () => {
        justSavedNormalizedUrl = Jobsmith.normalizeUrl(job.url || location.href);
        await Jobsmith.upsertApplication(job);
        card.remove();
        lastSignature = "";
        await scanPage();
      });
      actions.appendChild(mark);
    }
    const bookmark = document.createElement("button");
    bookmark.className = "jobsmith-btn secondary";
    bookmark.type = "button";
    bookmark.textContent = bookmarked ? "Remove bookmark" : "Save for later";
    bookmark.addEventListener("click", async () => {
      if (bookmarked) {
        await Jobsmith.removeBookmark(job.url || location.href);
      } else {
        await Jobsmith.upsertBookmark(job);
      }
      lastSignature = "";
      await scanPage();
    });
    const close = document.createElement("button");
    close.className = "jobsmith-btn secondary";
    close.type = "button";
    close.textContent = "Dismiss";
    close.addEventListener("click", () => {
      dismiss(cardKey);
      card.remove();
    });
    actions.appendChild(bookmark);
    actions.appendChild(close);
    card.appendChild(actions);
    document.documentElement.appendChild(card);
  }

  function showResumeOffer(job, filename) {
    removeUi(".jobsmith-resume-offer");
    const key = "resume:" + Jobsmith.normalizeUrl(location.href) + ":" + filename;
    if (dismissed(key)) return;
    const offer = document.createElement("div");
    offer.className = "jobsmith-resume-offer";
    offer.innerHTML =
      "<h2>Resume selected</h2>" +
      '<p class="jobsmith-muted">Detected <strong>' +
      escapeHtml(filename) +
      "</strong>. Record this application? Jobsmith will not submit anything.</p>";
    const actions = document.createElement("div");
    actions.className = "jobsmith-actions";
    const mark = document.createElement("button");
    mark.className = "jobsmith-btn";
    mark.type = "button";
    mark.textContent = "Mark as applied";
    mark.addEventListener("click", async () => {
      justSavedNormalizedUrl = Jobsmith.normalizeUrl(job.url || location.href);
      await Jobsmith.upsertApplication({ ...job, resumeFilename: filename });
      offer.remove();
      lastSignature = "";
      await scanPage();
    });
    const later = document.createElement("button");
    later.className = "jobsmith-btn secondary";
    later.type = "button";
    later.textContent = "Not now";
    later.addEventListener("click", () => {
      dismiss(key);
      offer.remove();
    });
    actions.appendChild(mark);
    actions.appendChild(later);
    offer.appendChild(actions);
    document.documentElement.appendChild(offer);
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function currentJob() {
    return Jobsmith.extractJob(document, location.href);
  }

  function announce(job) {
    // Lets an open side panel follow single-page navigation and late content.
    const key = JSON.stringify([job.url, job.company, job.jobTitle, job.resumeFilename, job.isJobPage]);
    if (key === announced) return;
    announced = key;
    try {
      chrome.runtime.sendMessage({ type: "JOBSMITH_PAGE_CHANGED" }).catch(() => {});
    } catch (_err) {
      // The extension was reloaded or removed.
    }
  }

  function clearAllUi() {
    clearDuplicateUi();
    removeUi(".jobsmith-card, .jobsmith-resume-offer, .jobsmith-saved");
  }

  async function scanPage() {
    if (!active) return null;
    const job = await currentJob();
    const applications = await Jobsmith.getApplications();
    const bookmarks = await Jobsmith.getBookmarks();
    if (!active) return null;
    announce(job);
    const duplicate = Jobsmith.findDuplicate(job, applications);
    const bookmarked = Boolean(Jobsmith.findBookmark(job, bookmarks));
    const currentNormalized = Jobsmith.normalizeUrl(job.url);
    const justSavedThisPage =
      justSavedNormalizedUrl && justSavedNormalizedUrl === currentNormalized;

    if (!job.isJobPage) {
      // Exact URL matches still warn on pages that were recorded manually.
      const exact = duplicate && duplicate.level === "strong" ? duplicate : null;
      const quietSignature = JSON.stringify({
        url: currentNormalized,
        duplicateId: exact && exact.match.id,
        saved: Boolean(justSavedThisPage),
      });
      if (quietSignature === lastSignature) return job;
      lastSignature = quietSignature;
      clearAllUi();
      if (exact && justSavedThisPage) showSavedConfirmation(exact.match);
      else if (exact) showBanner(exact.match);
      return job;
    }

    const signature = JSON.stringify({
      url: currentNormalized,
      company: job.company,
      jobTitle: job.jobTitle,
      resume: job.resumeFilename,
      duplicateId: duplicate && duplicate.match && duplicate.match.id,
      level: duplicate && duplicate.level,
      bookmarked,
    });
    if (signature === lastSignature && document.querySelector(".jobsmith-banner, .jobsmith-toast, .jobsmith-card, .jobsmith-saved")) {
      return job;
    }
    lastSignature = signature;
    clearDuplicateUi();
    if (duplicate && duplicate.level === "strong" && justSavedThisPage) {
      // The record was written by this click. Do not treat the current page's
      // own new row as a duplicate warning.
      removeUi(".jobsmith-toast");
      showSavedConfirmation(duplicate.match);
      showRecordCard(job, true, bookmarked);
    } else if (duplicate && duplicate.level === "strong") {
      removeUi(".jobsmith-saved");
      showBanner(duplicate.match);
      showRecordCard(job, true, bookmarked);
    } else if (duplicate && duplicate.level === "medium") {
      removeUi(".jobsmith-saved");
      showToast(job, duplicate.match);
      showRecordCard(job, false, bookmarked);
    } else {
      removeUi(".jobsmith-saved");
      showRecordCard(job, false, bookmarked);
    }
    if (job.resumeFilename && job.resumeFilename !== lastResume) {
      lastResume = job.resumeFilename;
      if (!duplicate || duplicate.level !== "strong") {
        showResumeOffer(job, job.resumeFilename);
      }
    }
    return job;
  }

  function onFileChange(event) {
    if (!active) return;
    const input = event.target;
    if (!input || input.tagName !== "INPUT" || input.type !== "file") return;
    const file = input.files && input.files[0];
    if (!file || !Jobsmith.isResumeFile(file.name)) return;
    currentJob().then((job) => {
      if (!active || !job.isJobPage) return;
      lastResume = file.name;
      job.resumeFilename = file.name;
      showResumeOffer(job, file.name);
    });
  }

  function scheduleScan() {
    window.clearTimeout(scanTimer);
    if (!active) return;
    scanTimer = window.setTimeout(() => {
      syncUrl();
      scanPage().catch(() => {});
    }, 250);
  }

  function syncUrl() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    lastResume = "";
    lastSignature = "";
    justSavedNormalizedUrl = "";
    removeUi(".jobsmith-resume-offer");
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return undefined;
    if (message.type !== "JOBSMITH_GET_PAGE" && message.type !== "JOBSMITH_RESCAN") return undefined;
    Jobsmith.hasConsent()
      .then(async (granted) => {
        if (!granted) {
          stop();
          sendResponse({ ok: false, consent: false });
          return;
        }
        start();
        if (message.type === "JOBSMITH_GET_PAGE") {
          const job = await currentJob();
          const applications = await Jobsmith.getApplications();
          const bookmarks = await Jobsmith.getBookmarks();
          sendResponse({
            ok: true,
            job,
            duplicate: Jobsmith.findDuplicate(job, applications),
            bookmarked: Boolean(Jobsmith.findBookmark(job, bookmarks)),
          });
          return;
        }
        syncUrl();
        if (message.justSaved) {
          justSavedNormalizedUrl = Jobsmith.normalizeUrl(location.href);
        }
        lastSignature = "";
        sendResponse({ ok: true, job: await scanPage() });
      })
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[Jobsmith.CONSENT_KEY]) {
      if (Jobsmith.isConsentGranted(changes[Jobsmith.CONSENT_KEY].newValue)) start();
      else stop();
    }
    if (!active) return;
    if (changes.bookmarks) {
      lastSignature = "";
      scheduleScan();
    }
    if (changes.applications) {
      syncUrl();
      const current = Jobsmith.normalizeUrl(location.href);
      const hadCurrent = (changes.applications.oldValue || []).some(
        (item) =>
          (item.normalizedUrl || Jobsmith.normalizeUrl(item.url)) === current
      );
      const hasCurrent = (changes.applications.newValue || []).some(
        (item) =>
          (item.normalizedUrl || Jobsmith.normalizeUrl(item.url)) === current
      );
      if (!hadCurrent && hasCurrent) {
        justSavedNormalizedUrl = current;
      }
      lastSignature = "";
      scheduleScan();
    }
  });

  function onMutations(mutations) {
    const fromPage = mutations.some((mutation) => {
      const node = mutation.target;
      return !(node && node.closest && node.closest(".jobsmith-banner, .jobsmith-toast, .jobsmith-card, .jobsmith-resume-offer, .jobsmith-saved"));
    });
    if (!fromPage && location.href === lastUrl) return;
    scheduleScan();
  }

  // Nothing on the page is read until the user has agreed to the disclosure.
  function start() {
    if (active) return;
    active = true;
    document.addEventListener("change", onFileChange, true);
    lastUrl = location.href;
    scanPage().catch(() => {});
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener("popstate", scheduleScan);
    if (window.navigation) window.navigation.addEventListener("currententrychange", scheduleScan);
  }

  function stop() {
    if (!active) return;
    active = false;
    window.clearTimeout(scanTimer);
    document.removeEventListener("change", onFileChange, true);
    if (observer) observer.disconnect();
    observer = null;
    window.removeEventListener("popstate", scheduleScan);
    if (window.navigation) window.navigation.removeEventListener("currententrychange", scheduleScan);
    clearAllUi();
    lastUrl = lastResume = lastSignature = justSavedNormalizedUrl = announced = "";
  }

  Jobsmith.hasConsent()
    .then((granted) => {
      if (granted) start();
    })
    .catch(() => {});
})();
