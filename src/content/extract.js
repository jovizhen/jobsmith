(function (root) {
  const textApi = root.Hirember || {};

  function textOf(node) {
    if (!node) return "";
    return String(node.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  // The extension's own card and prompts are not page content.
  function isOwnUi(node) {
    return Boolean(node && node.closest && node.closest("[class^='hirember-']"));
  }

  function pageNodes(doc, selector) {
    return Array.from(doc.querySelectorAll(selector)).filter((node) => !isOwnUi(node));
  }

  function firstText(doc, selectors) {
    for (const selector of selectors) {
      let node = doc.querySelector(selector);
      if (isOwnUi(node)) node = pageNodes(doc, selector)[0];
      const value = textOf(node);
      if (value) return value;
    }
    return "";
  }

  function attr(doc, selector, name) {
    const node = doc.querySelector(selector);
    return node ? String(node.getAttribute(name) || "").trim() : "";
  }

  function flattenJsonLd(value, out) {
    if (!value) return out;
    if (Array.isArray(value)) {
      value.forEach((item) => flattenJsonLd(item, out));
      return out;
    }
    if (typeof value !== "object") return out;
    if (value["@graph"]) flattenJsonLd(value["@graph"], out);
    out.push(value);
    return out;
  }

  function isJobPosting(node) {
    const type = node && node["@type"];
    if (!type) return false;
    const types = Array.isArray(type) ? type : [type];
    return types.some((item) => String(item).toLowerCase() === "jobposting");
  }

  function orgName(org) {
    if (!org) return "";
    if (typeof org === "string") return org.trim();
    if (Array.isArray(org)) return orgName(org[0]);
    return String(org.name || org.legalName || "").trim();
  }

  function parseJsonLd(doc) {
    const scripts = Array.from(
      doc.querySelectorAll('script[type="application/ld+json"]')
    );
    const nodes = [];
    for (const script of scripts) {
      const raw = script.textContent || "";
      try {
        flattenJsonLd(JSON.parse(raw), nodes);
      } catch (_err) {
        // Ignore invalid JSON-LD blocks.
      }
    }
    return nodes.find(isJobPosting) || null;
  }

  function htmlToText(value) {
    return String(value || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const detectSource = (url) => textApi.detectSource(url);

  function extractLinkedIn(doc) {
    return {
      company: firstText(doc, [
        ".job-details-jobs-unified-top-card__company-name a",
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name a",
        ".jobs-unified-top-card__company-name",
        ".topcard__org-name-link",
        "a.topcard__org-name-link",
      ]),
      jobTitle: firstText(doc, [
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        "h1.t-24",
        ".top-card-layout__title",
        "h1",
      ]),
      description: firstText(doc, [
        "#job-details",
        ".jobs-description__content",
        ".jobs-box__html-content",
        ".description__text",
        ".show-more-less-html__markup",
      ]),
    };
  }

  function slugToName(slug) {
    let value = String(slug || "");
    try {
      value = decodeURIComponent(value);
    } catch (_err) {
      // Keep the raw slug.
    }
    return value
      .replace(/[-_]+/g, " ")
      .trim()
      .replace(/\b[a-z]/g, (c) => c.toUpperCase());
  }

  function boardSlug(url) {
    try {
      const u = new URL(url);
      return u.searchParams.get("for") || u.pathname.split("/").filter(Boolean)[0] || "";
    } catch (_err) {
      return "";
    }
  }

  function greenhouseEmbeddedCompany(doc) {
    for (const script of Array.from(doc.querySelectorAll("script"))) {
      const raw = script.textContent || "";
      if (!raw.includes("__remixContext")) continue;
      const match = raw.match(/"company_name"\s*:\s*("(?:[^"\\]|\\.)*")/);
      if (!match) continue;
      try {
        const name = String(JSON.parse(match[1])).trim();
        if (name) return name;
      } catch (_err) {
        // Fall through to other sources.
      }
    }
    return "";
  }

  function greenhouseTitleCompany(doc, jobTitle) {
    const title = String(doc.title || "").trim();
    const prefix = "Job Application for " + jobTitle + " at ";
    if (jobTitle && title.startsWith(prefix)) return title.slice(prefix.length).trim();
    const match = title.match(/^Job Application for .* at (.+)$/i);
    return match ? match[1].trim() : "";
  }

  function extractGreenhouse(doc, url) {
    const jobTitle =
      firstText(doc, [".job__title h1", ".app-title", "h1.app-title", "h1"]) ||
      attr(doc, 'meta[property="og:title"]', "content");
    const logo = attr(doc, ".logo img", "alt").replace(/\s*logo$/i, "").trim();
    return {
      company:
        firstText(doc, [".company-name", "#header .company-name"]).replace(/^at\s+/i, "") ||
        greenhouseEmbeddedCompany(doc) ||
        greenhouseTitleCompany(doc, jobTitle) ||
        logo ||
        attr(doc, 'meta[property="og:site_name"]', "content") ||
        slugToName(boardSlug(url)),
      jobTitle,
      description: firstText(doc, [".job__description", "#content", ".content", "#job-details"]),
    };
  }

  function extractLever(doc) {
    const logoAlt = attr(doc, ".main-header-logo img", "alt").replace(
      /\s+logo$/i,
      ""
    );
    return {
      company:
        logoAlt ||
        firstText(doc, [".main-header-text-logo", ".posting-categories .sort-by-time"]) ||
        attr(doc, 'meta[property="og:site_name"]', "content"),
      jobTitle: firstText(doc, [".posting-headline h2", ".posting-headline", "h2", "h1"]),
      description: firstText(doc, [
        ".section.page-centered[data-qa='job-description']",
        ".posting-page .section",
        ".content",
        ".posting-description",
      ]),
    };
  }

  function splitTitle(title) {
    const value = String(title || "").trim();
    const patterns = [
      /^(.*?)\s+at\s+(.*)$/i,
      /^(.*?)\s+[|\-–—]\s+(.*)$/,
    ];
    for (const pattern of patterns) {
      const match = value.match(pattern);
      if (match) {
        return { jobTitle: match[1].trim(), company: match[2].trim() };
      }
    }
    return { jobTitle: value, company: "" };
  }

  function cleanCompany(value) {
    return String(value || "")
      .replace(/^(?:careers?|jobs?|working|work|life)\s+(?:at|@)\s+/i, "")
      .replace(/\s+(?:careers?|jobs|job board|career site)$/i, "")
      .trim();
  }

  const squash = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // On a known job page, prefer the last segment of "Role - Team - Company",
  // unless only an earlier segment names the site ("Brand - Tagline").
  function companyFromTitle(title, heading, hostName) {
    const value = String(title || "").trim();
    const at = value.match(/\s(?:at|@)\s+([^|@·]+?)(?:\s+·\s+[^|@·]+)?$/i);
    if (at) return cleanCompany(at[1]);
    const parts = value.split(/\s+[|\-–—·•]\s+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) {
      const only = cleanCompany(value);
      return only !== value ? only : "";
    }
    const h = String(heading || "").toLowerCase();
    const candidates = parts.filter((part) => !h || !h.includes(part.toLowerCase()));
    const last = candidates[candidates.length - 1] || "";
    const host = squash(hostName);
    if (host.length >= 4 && !squash(last).includes(host)) {
      const branded = candidates.find((part) => squash(part).includes(host));
      if (branded) return cleanCompany(branded);
    }
    return cleanCompany(last);
  }

  function companyFromHost(url) {
    try {
      const labels = new URL(url).hostname.toLowerCase().split(".");
      if (labels.length < 2 || /^\d+$/.test(labels[labels.length - 1])) return "";
      if (labels[labels.length - 2] === "myworkdayjobs") return slugToName(labels[0]);
      const second = labels[labels.length - 2];
      const name = /^(co|com|org|ac)$/.test(second) && labels.length > 2 ? labels[labels.length - 3] : second;
      return slugToName(name.replace(/^(.{3,}?)[-]?(careers|jobs)$/, "$1"));
    } catch (_err) {
      return "";
    }
  }

  function extractGeneric(doc, url, jobLike) {
    const ogTitle = attr(doc, 'meta[property="og:title"]', "content");
    const ogSite = attr(doc, 'meta[property="og:site_name"]', "content");
    let heading = jobLike ? visibleHeading(doc) : firstText(doc, ["h1", "h2"]);
    if (jobLike && /^(job|position|role) (details|description|posting)$/i.test(heading)) {
      const better = splitTitle(ogTitle || doc.title).jobTitle;
      if (better && !/^(job|position|role) (details|description|posting)$/i.test(better)) heading = better;
    }
    const split = splitTitle(ogTitle || doc.title || heading);
    let fallbackCompany = ogSite || split.company;
    if (jobLike) {
      fallbackCompany =
        cleanCompany(ogSite) ||
        companyFromTitle(doc.title, heading, companyFromHost(url)) ||
        companyFromTitle(ogTitle, heading, companyFromHost(url)) ||
        (/ashbyhq\.com/i.test(url) ? slugToName(boardSlug(url)) : "") ||
        companyFromHost(url);
    }
    const description =
      (jobLike && sectionAfterHeading(doc)) ||
      firstText(doc, [
        "[data-hirember-description]",
        "#job-description",
        ".job-description",
        "article",
        "main",
      ]) || attr(doc, 'meta[name="description"]', "content");
    return {
      company:
        firstText(doc, ["[data-hirember-company]", ".company", ".company-name"]) ||
        fallbackCompany,
      jobTitle:
        firstText(doc, ["[data-hirember-title]"]) || heading || split.jobTitle,
      description,
    };
  }

  const EMBEDDED_FORMS =
    'iframe[src*="greenhouse.io/embed/job_app"], iframe[src*="jobs.ashbyhq.com"], iframe[src*="jobs.lever.co"], iframe[src*="apply.workable.com"]';

  function controlLabels(doc) {
    return pageNodes(doc, "a, button, [role=button], input[type=submit]")
      .map((node) => textOf(node) || String(node.getAttribute("value") || ""))
      .filter((label) => label && label.length < 40);
  }

  const APPLY_LABEL = /^(?:easy |quick |start )?apply\b|^i(?:'|’)?m interested$/i;

  function hasApplyControl(doc) {
    return controlLabels(doc).some((label) => APPLY_LABEL.test(label));
  }

  // Pages without <main> or <article>: start at a "Job description" heading.
  function sectionAfterHeading(doc) {
    if (doc.querySelector("[data-hirember-description], #job-description, .job-description, article, main")) return "";
    const heading = pageNodes(doc, "h2, h3").find((node) =>
      /^(?:job description|about (?:the|this) (?:role|job|position|work)|(?:role|position|job) (?:overview|summary)|overview|description|the role|what you(?:'|’)?ll do)$/i.test(textOf(node))
    );
    if (!heading) return "";
    let text = "";
    for (let node = heading.nextElementSibling; node && text.length < 400; node = node.nextElementSibling) {
      text += " " + textOf(node);
    }
    text = text.trim();
    if (text.length < 80 && heading.parentElement) {
      const parent = textOf(heading.parentElement);
      const at = parent.indexOf(textOf(heading));
      if (at >= 0) text = parent.slice(at + textOf(heading).length).trim();
    }
    return text.slice(0, 2000);
  }

  function bodyText(doc) {
    const body = doc.body || doc.querySelector("body");
    return body ? body.innerText || body.textContent || "" : "";
  }

  // Cheap check before measuring a page whose URL says nothing about jobs.
  function mayDescribeJob(doc, tier) {
    const body = doc.body || doc.querySelector("body");
    if (!body) return false;
    if (tier === "apply" && doc.querySelector('input[type="file"], ' + EMBEDDED_FORMS)) return true;
    return textApi.hasEvidence(String(body.textContent || "").slice(0, 200000));
  }

  function contentSignals(doc) {
    const labels = controlLabels(doc);
    const applies = labels.filter((label) => APPLY_LABEL.test(label));
    const submits = labels.some((label) => /^(?:submit|send|start|begin|continue)(?: your| my| the| to)? application$|^submit application/i.test(label));
    return {
      text: bodyText(doc),
      hasApply: applies.length > 0 || submits,
      applyCount: applies.length,
      hasForm: Boolean(doc.querySelector('input[type="file"]')),
      embeddedForm: Boolean(doc.querySelector(EMBEDDED_FORMS)),
    };
  }

  function propValue(node) {
    return node ? String(node.getAttribute("content") || "").trim() || textOf(node) : "";
  }

  function parseMicrodata(doc) {
    const scope = doc.querySelector('[itemtype*="schema.org/JobPosting" i]');
    if (!scope) return null;
    const org = scope.querySelector('[itemprop="hiringOrganization"]');
    return {
      title: propValue(scope.querySelector('[itemprop="title"]')),
      hiringOrganization: org ? propValue(org.querySelector('[itemprop="name"]')) || propValue(org) : "",
      description: propValue(scope.querySelector('[itemprop="description"]')),
    };
  }

  function visibleHeading(doc) {
    for (const selector of ["h1", "h2"]) {
      const nodes = pageNodes(doc, selector).filter((node) => textOf(node));
      const shown = nodes.find((node) => !node.getClientRects || node.getClientRects().length > 0);
      if (shown) return textOf(shown);
    }
    return firstText(doc, ["h1", "h2"]);
  }

  function isResumeFile(name) {
    return /\.(pdf|docx?|rtf|odt|txt|pages)$/i.test(String(name || ""));
  }

  function extractResumeFilename(doc) {
    const fileInput = Array.from(doc.querySelectorAll('input[type="file"]')).find(
      (input) => input.files && input.files[0] && isResumeFile(input.files[0].name)
    );
    if (fileInput) return fileInput.files[0].name;

    const named = firstText(doc, [
      "[data-hirember-resume]",
      ".jobs-document-upload-redesign-card__file-name",
      ".jobs-resume-picker__resume-name",
      ".resume-upload-filename",
      ".file-upload-filename",
    ]);
    if (named) return named.replace(/\s+/g, " ").trim();

    const candidates = pageNodes(doc, "span, div, p, a, li")
      .filter((node) => (node.textContent || "").length < 400)
      .map((node) => textOf(node))
      .filter((value) => /\.(pdf|docx?|rtf)$/i.test(value) && value.length < 120);
    return candidates[0] || "";
  }

  function extractJob(doc, locationHref) {
    const url = locationHref || (doc.location && doc.location.href) || "";
    const jsonLd = parseJsonLd(doc) || parseMicrodata(doc);
    const fixture = Boolean(doc.querySelector("[data-hirember-job]"));
    const structured = Boolean(jsonLd);
    let jobLike = fixture || structured || textApi.looksLikeJobUrl(url);
    const tier = jobLike ? "" : textApi.contentTier(url);
    if (tier && mayDescribeJob(doc, tier)) {
      const extra = contentSignals(doc);
      const heading = firstText(doc, ["[data-hirember-title]"]) || visibleHeading(doc) || splitTitle(doc.title).jobTitle;
      jobLike = textApi.isLikelyJobPage({ ...extra, url, jobTitle: heading, pageTitle: doc.title });
    }
    const source = jsonLd ? "jsonld" : detectSource(url);
    let fields = { company: "", jobTitle: "", description: "" };

    if (jsonLd) {
      fields = {
        company: orgName(jsonLd.hiringOrganization),
        jobTitle: String(jsonLd.title || "").trim(),
        description: htmlToText(jsonLd.description || ""),
      };
    }

    const site =
      source === "linkedin"
        ? extractLinkedIn(doc)
        : source === "greenhouse"
          ? extractGreenhouse(doc, url)
          : source === "lever"
            ? extractLever(doc)
            : extractGeneric(doc, url, jobLike);

    fields.company = fields.company || site.company;
    fields.jobTitle = fields.jobTitle || site.jobTitle;
    fields.description = fields.description || site.description;

    if (!fields.company || !fields.jobTitle) {
      const generic = extractGeneric(doc, url, jobLike);
      fields.company = fields.company || generic.company;
      fields.jobTitle = fields.jobTitle || generic.jobTitle;
      fields.description = fields.description || generic.description;
    }

    const summarize = textApi.summarize || ((value) => String(value || "").slice(0, 250));
    const job = {
      url,
      company: fields.company,
      jobTitle: fields.jobTitle,
      jdSummary: summarize(fields.description, 250),
      resumeFilename: "",
      source,
    };

    const signals = { url, fixture, structured, jobTitle: job.jobTitle, pageTitle: doc.title };
    if (!fixture && !structured && textApi.classifyUrl(url) === "career") {
      signals.text = bodyText(doc);
      signals.hasApply = hasApplyControl(doc);
      signals.embeddedForm = Boolean(doc.querySelector(EMBEDDED_FORMS));
    }
    job.isJobPage = tier ? jobLike : textApi.isLikelyJobPage(signals);
    if (job.isJobPage) job.resumeFilename = extractResumeFilename(doc);
    return job;
  }

  const api = {
    extractJob,
    parseJsonLd,
    extractResumeFilename,
    isResumeFile,
  };
  root.Hirember = Object.assign(root.Hirember || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
