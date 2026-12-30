# Hirember — Job Application Tracker

Chrome extension MVP for “I can’t remember which jobs I already applied to.”

When you open a job page, Hirember extracts the company, title, and a short JD summary, then warns you if you already marked that job applied. History stays in `chrome.storage.local` on this browser only. There is no cloud sync and no backend.

Form autofill is out of scope for this MVP.

## Load unpacked

1. Clone this repo and check out the tracker branch.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. On the page that opens, review the disclosure and click **Agree and turn on**. Hirember reads no page data until you agree.
6. Pin Hirember if you want the popup handy.
7. Optional: open the side panel from the popup (**Open side panel**). It follows the active tab and keeps unsaved edits for each page while it stays open.

## Demo without LinkedIn

Serve the local fixtures, then open them in Chrome with the extension loaded:

```bash
python3 -m http.server 8765
```

- Exact URL / banner: [http://127.0.0.1:8765/fixtures/acme-frontend-engineer.html](http://127.0.0.1:8765/fixtures/acme-frontend-engineer.html)
- Tracking-param variant of the same job: [http://127.0.0.1:8765/fixtures/acme-frontend-engineer.html?utm_source=demo&ref=newsletter](http://127.0.0.1:8765/fixtures/acme-frontend-engineer.html?utm_source=demo&ref=newsletter)
- Similar company + title toast: [http://127.0.0.1:8765/fixtures/acme-frontend-similar.html](http://127.0.0.1:8765/fixtures/acme-frontend-similar.html)
- Unrelated job (no warning): [http://127.0.0.1:8765/fixtures/northwind-backend.html](http://127.0.0.1:8765/fixtures/northwind-backend.html)

Suggested walkthrough:

1. Open the Acme fixture. Confirm the popup extracted company, title, and summary.
2. Optionally choose a resume file. Hirember offers to record; it does not save until you confirm.
3. Click **Mark as applied** in the page card or popup. The first save should confirm the record was stored. It should not warn that the URL was already added.
4. Reload the same URL, or open the `utm_source` variant. A top banner should say you already applied.
5. Open the similar Acme fixture. A toast should warn that company and title look similar.
6. Open **Applied**, click the saved row, edit notes, and save. **Open job** returns to the original posting.
7. On a job page, click **Save for later**. Open the **Saved** tab, confirm company and title are visible, click **Open job** to return to the original posting, then remove the bookmark if you want. Saving for later does not mark the job applied and does not trigger duplicate-applied warnings.

Fixtures must be served over http. Hirember does not run on `file://` pages.

## Consent and privacy

The disclosure opens on first install and also appears in the popup until you agree. Use the **Privacy** link at the top of the popup to review it or turn Hirember off. Consent is stored under the `consent` key. Raise `CONSENT_VERSION` in `src/shared/storage.js` if data practices change, so users are asked again.

## How detection works

The on-page card and resume prompt appear only on likely job pages: pages with structured job posting data, posting URLs on known job sites, employer career pages whose content reads like a job description, and application pages (such as `/apply/<role>`) or other pages with clear hiring content. The popup works on any http(s) page, and an exact URL match shows the banner on any page.

**Strong match:** normalized application URL equals a saved URL. Hirember shows a dismissible top banner.

**Medium match:** the URL is different, but company **and** job title are both highly similar. Hirember shows a dismissible toast.

URL normalization strips the hash, a trailing slash, `utm_*` params, and common tracking params (`fbclid`, `gclid`, `refId`, `trackingId`, and similar).

Similarity normalizes case, whitespace, and punctuation. Company names drop suffixes such as `Inc` / `Corp`. A field counts as highly similar when the normalized strings are equal, token Jaccard overlap is at least 0.75, Levenshtein similarity is at least 0.85, or one string contains the other with a high length ratio. Details: [docs/DETECTION.md](docs/DETECTION.md).

## Recording rules

- Hirember never claims you applied unless you click **Mark as applied**.
- **Save for later** stores a bookmark only. Bookmarks are not applied records.
- A bookmarked job that is later marked applied stays in **Saved** until you remove it, and the list shows applied status.
- Duplicate banners and toasts are dismissible.
- Nothing is auto-submitted.

## Storage schema

All data lives in `chrome.storage.local`. Applied jobs use `applications`. Bookmarks use `bookmarks`:

```json
{
  "applications": [
    {
      "id": "uuid",
      "company": "Acme Corp",
      "jobTitle": "Senior Frontend Engineer",
      "appliedAt": "2026-12-24T15:04:05.000Z",
      "applicationDate": "2026-12-24",
      "url": "https://example.com/jobs/1",
      "normalizedUrl": "https://example.com/jobs/1",
      "jdSummary": "First ~250 characters of the job description…",
      "resumeFilename": "jane-doe.pdf",
      "notes": "Referred by Sam"
    }
  ],
  "bookmarks": [
    {
      "id": "uuid",
      "company": "Acme Corp",
      "jobTitle": "Senior Frontend Engineer",
      "savedAt": "2026-12-24T15:04:05.000Z",
      "savedDate": "2026-12-24",
      "url": "https://example.com/jobs/1",
      "normalizedUrl": "https://example.com/jobs/1",
      "jdSummary": "First ~250 characters of the job description…"
    }
  ]
}
```

## What is best-effort

- Extraction on LinkedIn job view, Greenhouse, Lever, and generic pages (including JSON-LD `JobPosting`)
- Resume filename capture
- Similarity warnings when titles or company names are abbreviated in unusual ways

Review extracted fields in the popup before saving. Site markup changes can break selectors.

## Tests

```bash
node --test tests/*.test.mjs
```
