/**
 * Background service worker: messaging hub + side panel enablement.
 */

import {
  getProfile,
  getSettings,
  saveLastJob,
  savePendingFill,
  getPendingFill,
  clearPendingFill
} from "../shared/storage.js";
import { rewriteResume, profileToFillMap } from "../shared/resume.js";

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function sendToLinkedIn(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Content script may not be injected yet (SPA navigation / first load).
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["src/content/linkedin.js"]
    });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message?.type) {
        case "CONTENT_READY":
          sendResponse({ ok: true });
          break;

        case "BG_EXTRACT_JOB": {
          const tab = message.tabId ? { id: message.tabId } : await getActiveTab();
          if (!tab?.id) throw new Error("No active tab");
          const res = await sendToLinkedIn(tab.id, { type: "EXTRACT_JOB" });
          if (res?.job) await saveLastJob(res.job);
          sendResponse(res);
          break;
        }

        case "BG_DISCOVER_FIELDS": {
          const tab = message.tabId ? { id: message.tabId } : await getActiveTab();
          if (!tab?.id) throw new Error("No active tab");
          const res = await sendToLinkedIn(tab.id, { type: "DISCOVER_FIELDS" });
          if (res?.job) await saveLastJob(res.job);
          sendResponse(res);
          break;
        }

        case "BG_OPEN_EASY_APPLY": {
          const tab = message.tabId ? { id: message.tabId } : await getActiveTab();
          if (!tab?.id) throw new Error("No active tab");
          sendResponse(await sendToLinkedIn(tab.id, { type: "OPEN_EASY_APPLY" }));
          break;
        }

        case "BG_PREPARE_FILL": {
          const profile = await getProfile();
          const fillMap = profileToFillMap(profile);
          const preview = Object.entries(fillMap)
            .filter(([, v]) => v)
            .map(([k, v]) => ({ key: k, value: v }));
          await savePendingFill({ fillMap, preview, preparedAt: new Date().toISOString() });
          sendResponse({ ok: true, preview, fillMap });
          break;
        }

        case "BG_CONFIRM_FILL": {
          const pending = await getPendingFill();
          if (!pending?.fillMap) throw new Error("Nothing prepared to fill. Prepare first.");
          const tab = message.tabId ? { id: message.tabId } : await getActiveTab();
          if (!tab?.id) throw new Error("No active tab");
          const res = await sendToLinkedIn(tab.id, {
            type: "FILL_EASY_APPLY",
            fillMap: pending.fillMap
          });
          await clearPendingFill();
          sendResponse({ ...res, confirmed: true });
          break;
        }

        case "BG_REWRITE_RESUME": {
          const profile = await getProfile();
          const settings = await getSettings();
          const job = message.job;
          if (!job?.title && !job?.description) throw new Error("No job data to tailor against.");
          const result = await rewriteResume({ profile, job, settings });
          sendResponse({ ok: true, result });
          break;
        }

        case "BG_OPEN_OPTIONS":
          await chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          break;

        case "BG_OPEN_SIDE_PANEL": {
          const tab = await getActiveTab();
          if (tab?.id && chrome.sidePanel?.open) {
            await chrome.sidePanel.open({ tabId: tab.id });
          }
          sendResponse({ ok: true });
          break;
        }

        default:
          // Allow content / popup passthrough noise.
          if (sender?.id === chrome.runtime.id) {
            sendResponse({ ok: false, error: `Unknown background message: ${message?.type}` });
          }
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});
