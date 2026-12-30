(function (root) {
  function parse(url) {
    try {
      const parsed = new URL(url);
      return /^https?:$/.test(parsed.protocol) ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function hostIs(host, domain) {
    return host === domain || host.endsWith("." + domain);
  }

  const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

  // Known job sites. Only URLs for a single posting count, so search
  // results, sign-in walls, and marketing pages on these hosts do not.
  const JOB_SITES = [
    {
      domain: "linkedin.com",
      source: "linkedin",
      test: (u) =>
        /^\/jobs\/view\/[^/]+/.test(u.pathname) ||
        (/^\/jobs\//.test(u.pathname) && u.searchParams.has("currentJobId")),
    },
    {
      domain: "greenhouse.io",
      source: "greenhouse",
      test: (u) =>
        /\/jobs\/\d+/.test(u.pathname) ||
        (/^\/embed\/job_app/.test(u.pathname) && u.searchParams.has("token")),
    },
    {
      domain: "lever.co",
      source: "lever",
      test: (u) => new RegExp("^/[^/]+/" + UUID, "i").test(u.pathname),
    },
    {
      domain: "ashbyhq.com",
      source: "generic",
      test: (u) => new RegExp("^/[^/]+/" + UUID, "i").test(u.pathname),
    },
    { domain: "myworkdayjobs.com", source: "generic", test: (u) => /\/(job|details)\/[^/]+/.test(u.pathname) },
    { domain: "myworkdaysite.com", source: "generic", test: (u) => /\/(job|details)\/[^/]+/.test(u.pathname) },
    { domain: "workable.com", source: "generic", test: (u) => /\/(j|view)\/[^/]+/.test(u.pathname) },
    { domain: "smartrecruiters.com", source: "generic", test: (u) => /^\/[^/]+\/\d{6,}/.test(u.pathname) },
    { domain: "icims.com", source: "generic", test: (u) => /\/jobs\/\d+/.test(u.pathname) },
    { domain: "bamboohr.com", source: "generic", test: (u) => /\/careers\/\d+|\/jobs\/view\.php/.test(u.pathname) },
    { domain: "jobvite.com", source: "generic", test: (u) => /\/job\/[^/]+/.test(u.pathname) },
    { domain: "breezy.hr", source: "generic", test: (u) => /^\/p\/[^/]+/.test(u.pathname) },
    { domain: "recruitee.com", source: "generic", test: (u) => /^\/o\/[^/]+/.test(u.pathname) },
    { domain: "rippling.com", source: "generic", test: (u) => /\/jobs\/[^/]+/.test(u.pathname) },
    { domain: "indeed.com", source: "generic", test: (u) => /^\/viewjob/.test(u.pathname) },
    { domain: "glassdoor.com", source: "generic", test: (u) => /^\/job-listing\//.test(u.pathname) },
    { domain: "wellfound.com", source: "generic", test: (u) => /^\/jobs\/\d+/.test(u.pathname) },
    { domain: "ziprecruiter.com", source: "generic", test: (u) => /^\/c\/[^/]+\/job\//i.test(u.pathname) },
    { domain: "ycombinator.com", source: "generic", test: (u) => /^\/companies\/[^/]+\/jobs\/[^/]+/.test(u.pathname) },
  ];

  const CAREER_SEGMENT =
    /^(jobs?|careers?|positions?|open-positions|open-roles|openings?|job-openings?|current-openings|vacanc(y|ies)|stellenangebote|join-us|joinus|work-with-us|work-for-us|job_details|job_detail|join-our-team|opportunities|job-details?|jobdetail|job-postings?|job-listings?|requisitions?)$/i;
  const CAREER_HOST = /^(jobs?|careers?|karriere|recruiting|talent|apply)\.|\.(jobs|careers)$|^[a-z0-9-]+(careers|jobs)\.[a-z.]+$/i;
  const LISTING_SEGMENT =
    /^(search|search-results|job-search|results|list|listings|all|all-jobs|browse|locations?|teams?|departments?|benefits|culture|life|life-at-.*|blog|news|events?|faq|faqs|login|signin|sign-in|signup|sign-up|register|auth|authwall|students|university|internships|how-we-hire|interviewing|saved|alerts|applications)$/i;
  const JOB_ID_PARAMS = ["gh_jid", "ashby_jid", "jobid", "job_id", "jobreqid", "requisitionid", "req_id"];

  function siteFor(u) {
    const host = u.hostname.toLowerCase();
    return JOB_SITES.find((site) => hostIs(host, site.domain)) || null;
  }

  function detectSource(url) {
    const u = parse(url);
    const site = u && siteFor(u);
    return site && site.test(u) ? site.source : "generic";
  }

  // Returns "posting" for a URL that identifies one job, "career" for a
  // likely employer career page that needs supporting content, or "".
  function classifyUrl(url) {
    const u = parse(url);
    if (!u) return "";
    const site = siteFor(u);
    if (site) return site.test(u) ? "posting" : "";

    const segments = u.pathname.split("/").filter(Boolean).map((s) => s.toLowerCase().replace(/\.html?$/, ""));
    const last = segments[segments.length - 1] || "";
    if (LISTING_SEGMENT.test(last)) return "";
    if (segments.some((s) => /^(login|signin|sign-in|signup|sign-up|authwall|blog|news|press|wiki)$/.test(s))) return "";

    const params = Array.from(u.searchParams.keys()).map((k) => k.toLowerCase());
    if (params.some((k) => JOB_ID_PARAMS.includes(k))) {
      return params.includes("gh_jid") || params.includes("ashby_jid") ? "posting" : "career";
    }

    const careerHost = CAREER_HOST.test(u.hostname);
    const index = segments.findIndex((s) => CAREER_SEGMENT.test(s));
    if (index >= 0 && index < segments.length - 1) return "career";
    if (careerHost && segments.length > 0 && !CAREER_SEGMENT.test(last)) return "career";
    return "";
  }

  function looksLikeJobUrl(url) {
    return classifyUrl(url) !== "";
  }

  const CONTENT_SIGNALS = [
    /responsibilit|what you(?:'|’)?ll (?:do|be doing|work on|own)|what you will (?:do|be doing|work on|own)|in this role|about (?:the|this) (?:role|job|position|opportunity)|job description|key duties|your impact|day[- ]to[- ]day/i,
    /qualifications|requirements|what we(?:'|’)?re looking for|what we are looking for|who you are|about you|what you(?:'|’)?ll (?:bring|need)|what you bring|you might be a|you may be a|nice to have/i,
    /years?(?:'|’)? (?:of )?(?:\w+ ){0,3}experience|experience (?:with|in|building|working|designing)/i,
    /full[- ]time|part[- ]time|employment type|job type|contract(?:or)? role|internship/i,
    /salary|compensation|pay range|base pay|benefits|perks|equity/i,
    /equal (?:employment )?opportunity|equal opportunity employer|without regard to/i,
  ];

  function contentScore(text) {
    const sample = String(text || "").slice(0, 30000);
    return CONTENT_SIGNALS.filter((re) => re.test(sample)).length;
  }

  // At least one signal must describe the work or who qualifies for it.
  function hasRoleSignal(text) {
    const sample = String(text || "").slice(0, 30000);
    return CONTENT_SIGNALS.slice(0, 3).some((re) => re.test(sample));
  }

  const LISTING_TITLE =
    /^(careers?|jobs?|open (?:roles|positions|jobs)|current openings|job openings|search jobs|job search|all jobs|join (?:us|our team)|work with us|open positions|vacancies|opportunities|teams|locations|benefits|our culture)\b/i;

  function isLikelyJobPage(signals) {
    if (signals.fixture || signals.structured) return true;
    const title = String(signals.jobTitle || "").trim();
    if (!title) return false;
    if (/^(just a moment|security check|access denied|attention required|are you a robot|verify you are human|page not found|404)/i.test(title) ||
        /^(just a moment|access denied|attention required)/i.test(signals.pageTitle || "")) return false;
    const kind = classifyUrl(signals.url);
    if (kind === "posting") return true;
    if (kind !== "career") return false;
    if (LISTING_TITLE.test(title) && title.length < 40) return false;
    if (signals.embeddedForm) return true;
    if (!hasRoleSignal(signals.text)) return false;
    const score = contentScore(signals.text);
    return score >= 3 || (score >= 2 && Boolean(signals.hasApply));
  }

  const api = { classifyUrl, looksLikeJobUrl, detectSource, contentScore, isLikelyJobPage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Hirember = Object.assign(root.Hirember || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
