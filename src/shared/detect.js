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
    /^(jobs?|careers?|positions?|open-positions|open-roles|openings?|job-openings?|current-openings|vacanc(y|ies)|stellenangebote|join-us|joinus|work-with-us|work-for-us|job_details|job_detail|join-our-team|opportunities|job-details?|jobdetail|job-postings?|job-listings?|requisitions?|remote-jobs?|viewjob|view-job|job-view|jobview)$/i;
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

  // URLs that classifyUrl() does not recognize can still hold a posting.
  // "apply" is an application-style URL, which is also common for loans,
  // admissions, and grants. "other" is any remaining page. Both need
  // stronger content evidence than a career URL. "" is never considered.
  const APPLY_SEGMENT = /^(apply|apply-now|applynow|apply-online|application|job-application|roles?|opportunity|postings?|gigs?|engagements?|listings?|explore|projects?|post|o|p|j)$/i;
  const WEAK_ID_PARAMS = ["jid", "job", "jobpostingid", "job_posting_id", "postingid", "posting_id", "openingid", "opening_id", "roleid", "role_id", "opportunityid", "opportunity_id", "vacancyid", "vacancy_id", "requisition_id", "reqid", "jobcode", "job_code", "jobnum", "jobnumber", "job_number"];
  const EXCLUDED_SEGMENT =
    /^(login|log-in|signin|sign-in|signup|sign-up|register|auth|authwall|logout|blog|blogs|news|newsroom|press|press-releases|wiki|articles?|advice|career-advice|guides?|insights|resources|learn|docs|documentation|help|support|templates?|job-descriptions?|job-description-templates?|salar(?:y|ies)|glossary|topics?|tags?|job-titles?|career-paths?|settings|account|dashboard|inbox|mail|messages|checkout|cart|pricing|privacy|terms|admissions?|scholarships?|grants?|loans?|mortgages?|credit-cards?|insurance|visas?|rentals?|apartments?)$/;
  const EXCLUDED_HOSTS = [
    "google.com", "gmail.com", "outlook.com", "live.com", "office.com", "sharepoint.com", "yahoo.com",
    "github.com", "gitlab.com", "stackoverflow.com", "wikipedia.org", "reddit.com", "ycombinator.com",
    "x.com", "twitter.com", "facebook.com", "instagram.com", "youtube.com", "medium.com", "substack.com",
    "quora.com", "slack.com", "discord.com", "chatgpt.com", "claude.ai", "amazon.com", "ebay.com",
    "atlassian.net", "notion.so", "figma.com", "canva.com", "dropbox.com", "zoom.us",
  ];

  function contentTier(url) {
    const u = parse(url);
    if (!u || classifyUrl(url)) return "";
    const host = u.hostname.toLowerCase();
    if (siteFor(u) || EXCLUDED_HOSTS.some((d) => hostIs(host, d))) return "";
    if (CAREER_HOST.test(host) || /^(mail|webmail|docs|news|blog|help|support|admissions?|apply)\./.test(host)) return "";
    const segments = u.pathname.split("/").filter(Boolean).map((s) => s.toLowerCase().replace(/\.html?$/, ""));
    const last = segments[segments.length - 1] || "";
    if (LISTING_SEGMENT.test(last) || CAREER_SEGMENT.test(last)) return "";
    if (segments.some((s) => EXCLUDED_SEGMENT.test(s) || CAREER_SEGMENT.test(s))) return "";
    const params = Array.from(u.searchParams.keys()).map((k) => k.toLowerCase());
    if (params.some((k) => WEAK_ID_PARAMS.includes(k))) return "apply";
    // Compound paths such as /tech-jobs/<slug> or /job-search/<slug>.
    const index = segments.findIndex((s) => APPLY_SEGMENT.test(s) || /(?:^|[-_])(?:jobs?|careers?|vacanc(?:y|ies))(?:$|[-_])/.test(s));
    if (index >= 0 && index < segments.length - 1) return "apply";
    if (/^(apply|apply-now|applynow)$/.test(last)) return "apply";
    return segments.length > 0 ? "other" : "";
  }

  const CONTENT_SIGNALS = [
    /responsibilit|what you(?:'|’)?ll (?:actually )?(?:do|be doing|work on|own)|what you will (?:do|be doing|work on|own)|what the work involves|in this role|about (?:the|this) (?:role|job|position|opportunity|work)|role overview|job description|key duties|your impact|day[- ]to[- ]day/i,
    /qualifications|requirements|(?:what|who) we(?:'|’)?re looking for|(?:what|who) we are looking for|who should apply|who this is for|who you are|about you|what you(?:'|’)?ll (?:bring|need)|what you bring|you might be a|you may be a|you(?:'|’)?re a good fit|ideal candidate|nice to have/i,
    /years?(?:'|’)? (?:of )?(?:\w+ ){0,3}experience|experience (?:with|in|building|working|designing)/i,
    /full[- ]time|part[- ]time|employment type|job type|contract(?:or)? role|internship|independent[- ]contractor|(?:hourly|remote) contract|(?:contract|engagement|role) type/i,
    /salary|compensation|pay range|base pay|benefits|perks|equity|hourly rate|[$£€]\s?\d[\d,.]*k?\s*(?:\/|per|an|a)\s*(?:hr|hour|yr|year)\b/i,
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

  // Stricter evidence for URLs outside the known career patterns.
  const EVIDENCE = {
    duties: /\bresponsibilities\b|\bwhat you(?:'|’)?ll (?:actually )?(?:do|be doing|work on|own)\b|\bwhat you will (?:do|be doing|work on|own)\b|\bwhat the work involves\b|\b(?:in|for) this role\b|\babout (?:the|this) (?:role|job|position|opportunity|work)\b|\b(?:job|role|position) (?:description|overview|summary|details)\b|\b(?:key|essential|primary|main) duties\b|\bduties (?:and|&) responsibilities\b|\bthe role\b/i,
    fit: /\bqualifications\b|\brequirements\b|\b(?:what|who) we(?:'|’)?re looking for\b|\b(?:what|who) we are looking for\b|\bwho (?:should apply|this is for|you are)\b|\bwhat you(?:'|’)?ll (?:bring|need)\b|\bwhat you bring\b|\b(?:you(?:'|’)?re|you are|you may be|you might be) a (?:good|great|strong) (?:fit|match)\b|\bideal candidate\b|\bskills (?:and|&) experience\b|\b\d+\+?\s*(?:or more )?years?(?:'|’)? (?:of )?(?:\w+ ){0,3}experience\b/i,
    terms: /\b(?:full|part)[- ]time\b|\b(?:job|employment|contract|engagement|role|position) type\b|\bindependent[- ]contractor\b|\b(?:hourly|remote|freelance) contract\b|\bcontract(?:or)? (?:role|position|work|basis)\b|\b(?:1099|w-2)\b|\b\d+\+?\s*(?:hours|hrs)\s*(?:\/|per|a)\s*(?:week|wk)\b|\btime commitment\b/i,
    pay: /\b(?:salary|compensation|pay range|pay rate|base pay|hourly (?:rate|pay)|competitive pay)\b|[$£€]\s?\d[\d,.]*k?\s*(?:usd\s*)?(?:\/|per|an|a)\s*(?:hr|hour|yr|year|annum|task)\b|\b\d+\s*(?:usd|eur|gbp)\s*(?:\/|per)\s*(?:hr|hour|year)\b|\bper (?:hour|annum)\b/i,
    hiring: /\b(?:your |a |upload |attach |submit )(?:resume|résumé|cv)\b|\b(?:resume|résumé|cv)\s*(?:\/|or|and|&)\s*(?:cv|cover letter|linkedin|portfolio)\b|\bcover letter\b|\bwork authori[sz]ation\b|\bauthori[sz]ed to work\b|\bvisa sponsorship\b|\bequal (?:employment )?opportunity\b|\bwithout regard to\b|\bhiring process\b|\b(?:why|how to) apply\b|\b(?:apply|application) for this (?:job|role|position)\b|\bwe(?:'|’)?re hiring\b|\bwe are hiring\b|\bbackground (?:check|and identity verification)\b|\b(?:ai|phone|screening) interview\b|\binterview process\b/i,
  };
  // Wording that is specific to hiring and rare on loan, school, or grant forms.
  const HIRING_MARKER =
    /\b(?:job|role|position) (?:description|overview|summary|details|type)\b|\bemployment type\b|\babout (?:the|this) (?:role|job|position)\b|\b(?:in|for) this (?:role|position|job)\b|\b(?:required|preferred|minimum|basic|desired|ideal|core|key|essential) qualifications\b|\bwhat you(?:'|’)?ll (?:actually )?(?:do|be doing|work on)\b|\bwhat you will (?:do|be doing|work on)\b|\bwhat the work involves\b|\bindependent[- ]contractor\b|\b(?:key|primary|essential|main|core) responsibilities\b|\bideal candidate\b|\b(?:hourly|remote) contract\b/i;
  const NOT_A_JOB =
    /\b(?:annual percentage rate|apr|credit score|credit limit|minimum credit|loan amount|tuition|admissions?|transcripts?|gpa|letters? of recommendation|financial aid|scholarship|grant (?:application|program|funding)|security deposit|lease term|monthly rent)\b/gi;
  const ARTICLE_TITLE =
    /\b(?:job descriptions?|templates?|examples?|samples?|how to|what (?:is|does|do)|guide|salary|salaries|interview questions|resume|résumé|cover letter|career path|skills)\b/i;

  // Loose pre-check. textContent runs adjacent blocks together, so this
  // avoids word boundaries.
  const PREFILTER = new RegExp(HIRING_MARKER.source.replace(/\\b/g, "") + "|responsibilities|cover letter|equal opportunity", "i");

  function hasEvidence(text) {
    return PREFILTER.test(String(text || ""));
  }

  function contentLooksLikeJob(tier, signals, title) {
    const text = String(signals.text || "").slice(0, 30000);
    if (text.length < 300) return false;
    if (LISTING_TITLE.test(title) || /^(?:explore|browse|find|search|discover|all|latest|featured)\b.*\b(?:jobs|roles|opportunities|positions|openings|gigs|projects)\b/i.test(title)) return false;
    if ((signals.applyCount || 0) > 4) return false;
    const hit = {};
    for (const key of Object.keys(EVIDENCE)) hit[key] = EVIDENCE[key].test(text);
    const marker = HIRING_MARKER.test(text);
    const offTopic = new Set((text.match(NOT_A_JOB) || []).map((m) => m.toLowerCase())).size;
    const action = Boolean(signals.hasApply || signals.hasForm || signals.embeddedForm);

    if (tier === "apply") {
      if (signals.embeddedForm) return true;
      if (offTopic >= 2 || /\b(?:templates?|examples?|how to write)\b/i.test(title)) return false;
      // A bare application form: resume upload plus another hiring cue.
      if (signals.hasForm && /\b(?:resume|résumé|cv)\b/i.test(text) &&
          /\bcover letter\b|\bwork authori[sz]ation\b|\bauthori[sz]ed to work\b|\bvisa sponsorship\b|\b(?:apply|applying|application) (?:for|to) (?:this|the)\b|\bthis (?:role|position|job)\b|\bdesired salary\b|\bsalary expectations?\b/i.test(text)) return true;
      if (!hit.duties || !hit.fit || !(hit.terms || hit.pay)) return false;
      return marker;
    }

    if (offTopic >= 2) return false;
    if (ARTICLE_TITLE.test(title) || ARTICLE_TITLE.test(signals.pageTitle || "")) return false;
    if (!marker || !hit.duties || !hit.fit || !action) return false;
    if (hit.terms && hit.pay) return hit.hiring || Boolean(signals.hasApply);
    return Boolean(signals.hasApply) && hit.hiring && (hit.terms || hit.pay);
  }

  function isLikelyJobPage(signals) {
    if (signals.fixture || signals.structured) return true;
    const title = String(signals.jobTitle || "").trim();
    if (!title) return false;
    if (/^(just a moment|security check|access denied|attention required|are you a robot|verify you are human|page not found|404)/i.test(title) ||
        /security checkpoint/i.test(title) ||
        /^(just a moment|access denied|attention required)|security checkpoint/i.test(signals.pageTitle || "")) return false;
    const kind = classifyUrl(signals.url);
    if (kind === "posting") return true;
    if (kind !== "career") {
      const tier = contentTier(signals.url);
      return tier ? contentLooksLikeJob(tier, signals, title) : false;
    }
    if (LISTING_TITLE.test(title) && title.length < 40) return false;
    if (signals.embeddedForm) return true;
    if (!hasRoleSignal(signals.text)) return false;
    const score = contentScore(signals.text);
    return score >= 3 || (score >= 2 && Boolean(signals.hasApply));
  }

  const api = { classifyUrl, contentTier, hasEvidence, looksLikeJobUrl, detectSource, contentScore, isLikelyJobPage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Hirember = Object.assign(root.Hirember || {}, api);
})(typeof globalThis !== "undefined" ? globalThis : this);
