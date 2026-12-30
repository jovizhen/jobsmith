# Detection, extraction, and fragility

Jobsmith is a local tracker. It never submits applications and never bypasses CAPTCHAs or anti-bot checks.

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

## Extraction (best-effort)

Order:

1. JSON-LD `JobPosting` (`title`, `hiringOrganization.name`, `description`)
2. LinkedIn job-view selectors
3. Greenhouse selectors
4. Lever selectors
5. Generic fallbacks: `data-jobsmith-*`, `h1`, Open Graph, `document.title`

The JD summary is the first ~250 characters of extracted description text (target range 200–300).

Resume filename is best-effort: a selected `<input type="file">` name, then a few visible filename labels. Many sites hide the real file name.

These selectors drift. LinkedIn, Greenhouse, and Lever markup changes will reduce extraction quality. Always review the popup fields before marking applied.

## Recording

A job is saved as applied only when the user clicks **Mark as applied** in the popup or page UI. Selecting a resume can offer to record; it does not record by itself.

**Save for later** writes a bookmark. Duplicate applied detection reads `applications` only, never `bookmarks`.
