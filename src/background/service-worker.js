chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["applications", "bookmarks"], (data) => {
    const patch = {};
    if (!Array.isArray(data.applications)) patch.applications = [];
    if (!Array.isArray(data.bookmarks)) patch.bookmarks = [];
    if (Object.keys(patch).length) chrome.storage.local.set(patch);
  });
});
