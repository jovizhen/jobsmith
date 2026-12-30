# Detection, extraction, and fragility

Hirember is a local tracker. It never submits applications and never bypasses CAPTCHAs or anti-bot checks.

## URL match (strong)

A saved application matches the current page when normalized URLs are equal.

Normalization:

- Drop the hash
- Strip a trailing slash on the path
- Remove `utm_*` query params
- Remove common tracking params such as `fbclid`, `gclid`, `ref`, `refId`, `trackingId`, `trk`
- Sort remaining query params

Exact URL matches show a dismissible top banner.

## Company + title match (medium)

Used only when the URL is different. **Both** company and job title must be highly similar.

Each field is normalized by lowercasing, stripping accents/punctuation, and collapsing whitespace. Company names also drop legal suffixes (`inc`, `llc`, `corp`, …). Titles expand a few abbreviations (`sr` → `senior`).

A field is highly similar when any of these is true:

- Normalized strings are equal
- Token Jaccard overlap ≥ **0.75**
- Levenshtein similarity ≥ **0.85**
- One normalized string contains the other, shorter length ≥ 4, and shorter/longer ≥ 0.6

Medium matches show a dismissible floating toast.

## Which pages get the on-page card

`src/shared/detect.js` decides whether a page is likely a single job posting:

1. Structured data: JSON-LD or microdata `JobPosting`.
2. Known job sites (LinkedIn, Greenhouse, Lever, Ashby, Workday, and others): only URLs for one posting.
3. Employer pages with an embedded job id such as `gh_jid` or `ashby_jid`, unless the path is a search or listing page.
4. Other employer career URLs (`/careers/...`, `/jobs/...`, `careers.example.com/...`): the page also needs an embedded application form, or job description wording such as responsibilities and qualifications. At least three kinds of wording are required, or two plus an Apply button.
5. Application-style URLs (`/apply/<slug>`, `/roles/<slug>`, `/opportunity/<slug>`, `/tech-jobs/<slug>`, or an id such as `?jid=`): these shapes are also used for loans, schools, and grants, so the page needs hiring-specific wording (for example "job description", "what you'll do", or "required qualifications") plus duties, qualifications, and employment terms or pay. A form with a resume upload and another hiring question also counts.
6. Any other URL: the page needs the same hiring-specific wording, duties, qualifications, terms and pay, and an Apply button or form. Homepages, articles, templates, and common mail, document, and social sites are excluded.

Search, listing, sign-in, and bot-check pages are skipped, as are application pages about credit, admissions, or rentals. The content wording is English, so pages in other languages usually need structured data.

On other pages the popup still works. If the user recorded that exact URL, the strong-match banner still appears there, without the card or resume prompt.

## Extraction (best-effort)

Order:

1. JSON-LD or microdata `JobPosting` (`title`, `hiringOrganization.name`, `description`)
2. LinkedIn job-view selectors
3. Greenhouse selectors, for both `job-boards.greenhouse.io` and legacy boards. The company comes from the embedded page data, the "Job Application for … at …" title, the logo, or the board name in the URL
4. Lever selectors
5. Generic fallbacks: `data-hirember-*`, `h1`, Open Graph, `document.title`. On job pages, wording such as "Careers at" is removed from the company, the part of the title that matches the domain is preferred, and the domain is the last fallback

The JD summary is the first ~250 characters of extracted description text (target range 200–300).

Resume filename is read only on job pages and is best-effort: the name of a document selected in an `<input type="file">`, then a few visible filename labels. Many sites hide the real file name.

These selectors drift. LinkedIn, Greenhouse, and Lever markup changes will reduce extraction quality. Always review the popup fields before marking applied.

## Recording

A job is saved as applied only when the user clicks **Mark as applied** in the popup or page UI. Selecting a resume can offer to record; it does not record by itself.

**Save for later** writes a bookmark. Duplicate applied detection reads `applications` only, never `bookmarks`.

## Consent and side panel refresh

The content script does not read the page until consent is stored. Withdrawing consent stops it in open tabs.

The side panel reloads the current page when the active tab changes, when a tab finishes loading, and when the content script reports a new URL or new job details. Without `host_permissions`, Chrome does not expose tab URLs to the panel, so the content script message covers single-page navigation. Unsaved edits are kept in memory per page.
