/**
 * LinkedIn Easy Apply content script.
 *
 * SELECTOR FRAGILITY
 * ------------------
 * LinkedIn frequently changes DOM structure, class names, and aria labels.
 * All selectors below are best-effort heuristics. Prefer:
 *   - role / aria-label / label text
 *   - stable data attributes when present
 * Avoid relying on hashed class names (e.g. .artdeco-*).
 * When LinkedIn ships UI changes, extraction or autofill may break until
 * selectors are updated. See docs/SELECTOR_FRAGILITY.md in the repo.
 */

(() => {
  const STATE = {
    lastJob: null,
    lastFields: []
  };

  function textOf(el) {
    return (el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim();
  }

  function firstMatch(selectors, root = document) {
    for (const sel of selectors) {
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch {
        /* invalid selector — skip */
      }
    }
    return null;
  }

  function extractJob() {
    const titleEl = firstMatch([
      ".job-details-jobs-unified-top-card__job-title h1",
      ".job-details-jobs-unified-top-card__job-title",
      "h1.t-24",
      "h1",
      "[data-test-job-title]"
    ]);

    const companyEl = firstMatch([
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".topcard__org-name-link",
      "[data-test-job-company]"
    ]);

    const descriptionEl = firstMatch([
      "#job-details",
      ".jobs-description__content",
      ".jobs-box__html-content",
      ".jobs-description-content__text",
      "article.jobs-description__container",
      "[data-test-job-description]"
    ]);

    const easyApplyBtn = findEasyApplyButton();

    const job = {
      title: textOf(titleEl) || document.title.replace(/\s*\|\s*LinkedIn.*$/i, "").trim(),
      company: textOf(companyEl),
      description: textOf(descriptionEl),
      url: location.href.split("?")[0],
      hasEasyApply: Boolean(easyApplyBtn),
      extractedAt: new Date().toISOString()
    };

    STATE.lastJob = job;
    return job;
  }

  function findEasyApplyButton(root = document) {
    const buttons = root.querySelectorAll("button, a[role='button']");
    for (const btn of buttons) {
      const label = `${btn.getAttribute("aria-label") || ""} ${textOf(btn)}`.toLowerCase();
      if (label.includes("easy apply")) return btn;
    }
    return firstMatch(
      [
        "button.jobs-apply-button",
        ".jobs-apply-button--top-card button",
        "[data-job-id] button.jobs-apply-button"
      ],
      root
    );
  }

  function normalizeLabel(raw) {
    return (raw || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function classifyField(label, input) {
    const l = normalizeLabel(label);
    const name = normalizeLabel(input?.name || input?.id || "");
    const type = (input?.type || "").toLowerCase();
    const autocomplete = normalizeLabel(input?.autocomplete || "");

    if (type === "email" || l.includes("email") || name.includes("email") || autocomplete === "email") {
      return "email";
    }
    if (
      type === "tel" ||
      l.includes("phone") ||
      l.includes("mobile") ||
      name.includes("phone") ||
      autocomplete.includes("tel")
    ) {
      return "phone";
    }
    if (l.includes("first name") || name.includes("first") || autocomplete === "given-name") {
      return "firstName";
    }
    if (l.includes("last name") || l.includes("surname") || name.includes("last") || autocomplete === "family-name") {
      return "lastName";
    }
    if (l === "name" || l.includes("full name") || autocomplete === "name") {
      return "fullName";
    }
    if (l.includes("city") || autocomplete === "address-level2") return "city";
    if (l.includes("location") || l.includes("city") || l.includes("country")) return "location";
    if (l.includes("linkedin")) return "linkedIn";
    if (l.includes("summary") || l.includes("cover letter") || l.includes("additional")) return "summary";
    return null;
  }

  function labelForInput(input) {
    if (input.id) {
      const byFor = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (byFor) return textOf(byFor);
    }
    const parentLabel = input.closest("label");
    if (parentLabel) return textOf(parentLabel);
    const formGroup = input.closest(".fb-dash-form-element, .jobs-easy-apply-form-element, .artdeco-text-input, form div");
    if (formGroup) {
      const lab = formGroup.querySelector("label, .fb-dash-form-element__label, span");
      if (lab) return textOf(lab);
    }
    return input.getAttribute("aria-label") || input.placeholder || input.name || "";
  }

  function discoverEasyApplyFields(root = document) {
    const modal =
      firstMatch(
        [
          ".jobs-easy-apply-modal",
          ".jobs-easy-apply-content",
          "[data-test-modal]",
          "div[role='dialog']"
        ],
        root
      ) || root;

    const inputs = modal.querySelectorAll("input:not([type='hidden']):not([type='file']):not([type='checkbox']):not([type='radio']), textarea, select");
    const fields = [];
    for (const input of inputs) {
      if (input.disabled || input.readOnly) continue;
      const label = labelForInput(input);
      const key = classifyField(label, input);
      fields.push({
        key,
        label,
        tag: input.tagName.toLowerCase(),
        type: input.type || "",
        name: input.name || "",
        id: input.id || "",
        currentValue: input.value || ""
      });
    }
    STATE.lastFields = fields;
    return fields;
  }

  function setNativeValue(el, value) {
    if (value == null) return false;
    const str = String(value);
    if (el.tagName === "SELECT") {
      const opt = [...el.options].find(
        (o) => normalizeLabel(o.text) === normalizeLabel(str) || o.value === str
      );
      if (!opt) return false;
      el.value = opt.value;
    } else {
      const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      desc?.set?.call(el, str);
      el.value = str;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  /**
   * Fill mapped fields only. Never clicks Submit / Review / Next automatically
   * in a way that completes an application — callers must not auto-submit.
   */
  function fillEasyApply(fillMap) {
    const modal =
      firstMatch([
        ".jobs-easy-apply-modal",
        ".jobs-easy-apply-content",
        "div[role='dialog']"
      ]) || document;

    const inputs = modal.querySelectorAll("input:not([type='hidden']):not([type='file']):not([type='checkbox']):not([type='radio']), textarea, select");
    const results = [];

    for (const input of inputs) {
      if (input.disabled || input.readOnly) continue;
      const label = labelForInput(input);
      let key = classifyField(label, input);
      let value = key ? fillMap[key] : undefined;

      if (key === "fullName") {
        value = [fillMap.firstName, fillMap.lastName].filter(Boolean).join(" ");
      }

      if (!value) {
        results.push({ label, key, status: "skipped", reason: "no mapped value" });
        continue;
      }

      const ok = setNativeValue(input, value);
      results.push({ label, key, status: ok ? "filled" : "failed", valuePreview: String(value).slice(0, 80) });
    }

    return results;
  }

  function openEasyApply() {
    const btn = findEasyApplyButton();
    if (!btn) return { ok: false, error: "Easy Apply button not found on this page." };
    btn.click();
    return { ok: true };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    (async () => {
      try {
        switch (message?.type) {
          case "PING":
            sendResponse({ ok: true, href: location.href });
            break;
          case "EXTRACT_JOB":
            sendResponse({ ok: true, job: extractJob() });
            break;
          case "DISCOVER_FIELDS":
            sendResponse({ ok: true, fields: discoverEasyApplyFields(), job: extractJob() });
            break;
          case "OPEN_EASY_APPLY":
            sendResponse(openEasyApply());
            break;
          case "FILL_EASY_APPLY":
            sendResponse({ ok: true, results: fillEasyApply(message.fillMap || {}) });
            break;
          case "GET_STATE":
            sendResponse({ ok: true, job: STATE.lastJob || extractJob(), fields: STATE.lastFields });
            break;
          default:
            sendResponse({ ok: false, error: `Unknown message: ${message?.type}` });
        }
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || String(err) });
      }
    })();
    return true;
  });

  // Soft announce readiness for the side panel / popup.
  chrome.runtime.sendMessage({ type: "CONTENT_READY", href: location.href }).catch(() => {});
})();
