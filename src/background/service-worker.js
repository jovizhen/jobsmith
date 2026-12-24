chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get("applications", (data) => {
    if (!Array.isArray(data.applications)) {
      chrome.storage.local.set({ applications: [] });
    }
  });
});
