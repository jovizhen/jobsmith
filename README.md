# Job Apply Assistant (Chrome MV3)

LinkedIn **Easy Apply** helper: save a base profile/resume, extract the job, generate a tailored resume (offline stub or optional LLM), preview autofill values, and fill the form **only after an explicit confirmation click**. The extension never submits the application for you.

## Load unpacked (Chrome)

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this repository folder (the one that contains `manifest.json`)
5. Pin **Job Apply Assistant** from the puzzle-piece menu

### First-run setup

1. Open the extension **Options** (or click **Settings** in the popup)
2. Fill your profile / paste resume text → **Save**
3. Leave **Use offline stub** checked for demos, or add an OpenAI-compatible API key and uncheck the stub

### Typical flow on LinkedIn

1. Go to a LinkedIn job page (`linkedin.com/jobs/...`)
2. Open the extension popup
3. **Refresh** to extract title + description
4. **Generate tailored resume** → review → **Download .md**
5. Click **Open Easy Apply** (or open it on the page)
6. **Scan form fields** → **Preview fill map** → review values
7. Click **Confirm fill (does not submit)** and accept the browser confirm dialog
8. Review the LinkedIn modal yourself and submit only if you want

## What works vs stubbed

| Feature | Status |
| --- | --- |
| Profile / settings in `chrome.storage.local` | Works |
| Job title / company / description extraction | Best-effort (fragile selectors) |
| Easy Apply open + field discovery | Best-effort |
| Autofill mapped text fields after confirm | Works for common label patterns |
| Auto-submit / CAPTCHA bypass | **Not implemented** (intentional) |
| Resume rewrite offline stub | Works (keyword-aware mock) |
| Resume rewrite via LLM | Optional; needs API key + stub unchecked |
| Export | Markdown download (`.md`); PDF not in v1 |
| Multi-site ATS support | Out of scope (LinkedIn Easy Apply only) |

## Project layout

```
manifest.json
src/background/service-worker.js   # messaging hub
src/content/linkedin.js            # LinkedIn DOM extract / fill
src/popup/                         # popup + side panel UI
src/options/                       # profile + API key
src/shared/storage.js              # chrome.storage helpers
src/shared/resume.js               # stub + LLM rewrite
docs/SELECTOR_FRAGILITY.md         # LinkedIn selector caveats
assets/                            # icons
```

## Privacy & safety

- Profile and API key stay in local extension storage on your machine
- No server of ours; LLM calls (if enabled) go to the API base URL you configure
- You must confirm before fill; submission remains a manual LinkedIn action

## Selector fragility

LinkedIn changes DOM often. See [docs/SELECTOR_FRAGILITY.md](docs/SELECTOR_FRAGILITY.md).

## Development notes

- Manifest V3, ES modules for background / popup / options
- Content script is a classic IIFE (injected on job URLs and on demand)
- Branch naming for agents: `cursor/<name>-d096`
