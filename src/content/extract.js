(function (root) {
  const textApi = root.Jobsmith || {};

  function textOf(node) {
    if (!node) return "";
    return String(node.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function firstText(doc, selectors) {
    for (const selector of selectors) {
      const node = doc.querySelector(selector);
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

  function detectSource(url) {
    const href = String(url || "");
    if (/linkedin\.com\/jobs/i.test(href)) return "linkedin";
    if (/greenhouse\.io/i.test(href)) return "greenhouse";
    if (/lever\.co/i.test(href)) return "lever";
    return "generic";
  }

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

  function extractGreenhouse(doc) {
    return {
      company:
        firstText(doc, [".company-name", "#header .company-name"]) ||
        attr(doc, 'meta[property="og:site_name"]', "content"),
      jobTitle: firstText(doc, [".app-title", "h1.app-title", "h1"]),
      description: firstText(doc, ["#content", ".content", "#job-details"]),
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

  function extractGeneric(doc) {
    const ogTitle = attr(doc, 'meta[property="og:title"]', "content");
    const ogSite = attr(doc, 'meta[property="og:site_name"]', "content");
    const heading = firstText(doc, ["h1", "h2"]);
    const split = splitTitle(ogTitle || doc.title || heading);
    const description =
      firstText(doc, [
        "[data-jobsmith-description]",
        "#job-description",
        ".job-description",
        "article",
        "main",
      ]) || attr(doc, 'meta[name="description"]', "content");
    return {
      company:
        firstText(doc, ["[data-jobsmith-company]", ".company", ".company-name"]) ||
        ogSite ||
        split.company,
      jobTitle:
        firstText(doc, ["[data-jobsmith-title]"]) || heading || split.jobTitle,
      description,
    };
  }

  function looksLikeJobUrl(url) {
    return /linkedin\.com\/jobs|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workable\.com|\/jobs\/|\/job\/|\/careers\/|\/career\/|\/apply|\/positions?\//i.test(
      String(url || "")
    );
  }

  function extractResumeFilename(doc) {
    const fileInput = Array.from(doc.querySelectorAll('input[type="file"]')).find(
      (input) => input.files && input.files[0] && input.files[0].name
    );
    if (fileInput) return fileInput.files[0].name;

    const named = firstText(doc, [
      "[data-jobsmith-resume]",
      ".jobs-document-upload-redesign-card__file-name",
      ".jobs-resume-picker__resume-name",
      ".resume-upload-filename",
      ".file-upload-filename",
    ]);
    if (named) return named.replace(/\s+/g, " ").trim();

    const candidates = Array.from(doc.querySelectorAll("span, div, p, a, li"))
      .map((node) => textOf(node))
      .filter((value) => /\.(pdf|docx?|rtf)$/i.test(value) && value.length < 120);
    return candidates[0] || "";
  }

  function extractJob(doc, locationHref) {
    const url = locationHref || (doc.location && doc.location.href) || "";
    const jsonLd = parseJsonLd(doc);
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
          ? extractGreenhouse(doc)
          : source === "lever"
            ? extractLever(doc)
            : extractGeneric(doc);

    fields.company = fields.company || site.company;
    fields.jobTitle = fields.jobTitle || site.jobTitle;
    fields.description = fields.description || site.description;

    if (!fields.company || !fields.jobTitle) {
      const generic = extractGeneric(doc);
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
      resumeFilename: extractResumeFilename(doc),
      source,
    };

    const fixture = Boolean(doc.querySelector("[data-jobsmith-job]"));
    job.isJobPage = Boolean(
      fixture ||
        jsonLd ||
        (looksLikeJobUrl(url) && (job.company || job.jobTitle)) ||
        (job.company && job.jobTitle && job.jdSummary)
    );
    return job;
  }

  const api = {
    extractJob,
    parseJsonLd,
    extractResumeFilename,
    looksLikeJobUrl,
    detectSource,
  };
  root.Jobsmith = Object.assign(root.Jobsmith || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
