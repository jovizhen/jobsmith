importScripts("../shared/storage.js");

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["applications", "bookmarks", Hirember.CONSENT_KEY], (data) => {
    const patch = {};
    if (!Array.isArray(data.applications)) patch.applications = [];
    if (!Array.isArray(data.bookmarks)) patch.bookmarks = [];
    if (Object.keys(patch).length) chrome.storage.local.set(patch);
    // Ask on first install, and on update only if the user has never answered
    // this version of the disclosure.
    const consent = data[Hirember.CONSENT_KEY];
    if (!consent || consent.version !== Hirember.CONSENT_VERSION) {
      chrome.tabs.create({ url: chrome.runtime.getURL("src/consent/consent.html") });
    }
  });
});
