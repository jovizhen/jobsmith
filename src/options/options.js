import {
  getProfile,
  saveProfile,
  getSettings,
  saveSettings,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS
} from "../shared/storage.js";

const form = document.getElementById("profile-form");
const status = document.getElementById("save-status");

function fillForm(profile, settings) {
  for (const [key, value] of Object.entries(profile)) {
    const el = form.elements.namedItem(key);
    if (!el) continue;
    el.value = value ?? "";
  }
  form.elements.namedItem("apiKey").value = settings.apiKey || "";
  form.elements.namedItem("apiBaseUrl").value = settings.apiBaseUrl || DEFAULT_SETTINGS.apiBaseUrl;
  form.elements.namedItem("model").value = settings.model || DEFAULT_SETTINGS.model;
  form.elements.namedItem("useOfflineStub").checked = settings.useOfflineStub !== false;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = new FormData(form);
  const profile = { ...DEFAULT_PROFILE };
  for (const key of Object.keys(DEFAULT_PROFILE)) {
    profile[key] = String(data.get(key) || "").trim();
  }
  const settings = {
    apiKey: String(data.get("apiKey") || "").trim(),
    apiBaseUrl: String(data.get("apiBaseUrl") || DEFAULT_SETTINGS.apiBaseUrl).trim(),
    model: String(data.get("model") || DEFAULT_SETTINGS.model).trim(),
    useOfflineStub: form.elements.namedItem("useOfflineStub").checked
  };
  await saveProfile(profile);
  await saveSettings(settings);
  status.textContent = "Saved.";
  setTimeout(() => {
    status.textContent = "";
  }, 2000);
});

(async () => {
  const [profile, settings] = await Promise.all([getProfile(), getSettings()]);
  fillForm(profile, settings);
})();
