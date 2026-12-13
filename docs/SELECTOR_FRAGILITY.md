# LinkedIn selector fragility

LinkedIn’s job and Easy Apply UI is a React SPA. Class names, wrapper structure, and modal markup change often (A/B tests, redesigns, locale differences).

## What this extension relies on

| Purpose | Strategy | Fragility |
| --- | --- | --- |
| Job title | Prefer top-card title selectors, then `h1`, then `document.title` | Medium — title usually present but selector path changes |
| Company | Top-card company link / text | Medium |
| Description | `#job-details`, `.jobs-description__content`, article containers | High — nested “see more” truncation can hide text until expanded |
| Easy Apply button | Text / `aria-label` containing “Easy Apply”, then `.jobs-apply-button` | Medium-high — external apply jobs have different CTAs |
| Easy Apply modal fields | `role="dialog"` / easy-apply modal; map by label / autocomplete / name heuristics | High — multi-step wizards, custom widgets, file upload only steps |
| Autofill | Set `value` via native setter + `input`/`change` events | Medium — some widgets ignore synthetic events |

## Intentional non-goals

- No CAPTCHA or anti-bot bypass.
- No automatic click of **Submit** / **Submit application**.
- No silent multi-step wizard completion; user reviews each step.

## When things break

Symptoms: empty job description, “Easy Apply not detected”, zero scanned fields, or fill skipped.

Mitigations for maintainers:

1. Open DevTools on a job page and Easy Apply modal; update selectors in `src/content/linkedin.js`.
2. Prefer accessible names (`aria-label`, associated `<label>`) over hashed CSS classes.
3. Keep a short fixture note (URL + date + screenshot) when updating selectors.
4. Re-test: extract → open Easy Apply → scan fields → preview → confirm fill.

## Last verified

Selectors authored for a generic LinkedIn Jobs / Easy Apply layout as of the MVP commit date. They are **not** guaranteed against future LinkedIn DOM changes — treat them as best-effort heuristics.
