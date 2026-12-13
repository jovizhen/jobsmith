/**
 * chrome.storage helpers for profile, settings, and last job snapshot.
 */

export const DEFAULT_PROFILE = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  linkedInUrl: "",
  city: "",
  state: "",
  country: "",
  summary: "",
  experience: "",
  education: "",
  skills: "",
  resumeText: ""
};

export const DEFAULT_SETTINGS = {
  apiKey: "",
  apiBaseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  useOfflineStub: true
};

export async function getProfile() {
  const { profile } = await chrome.storage.local.get({ profile: DEFAULT_PROFILE });
  return { ...DEFAULT_PROFILE, ...profile };
}

export async function saveProfile(profile) {
  const next = { ...DEFAULT_PROFILE, ...profile };
  await chrome.storage.local.set({ profile: next });
  return next;
}

export async function getSettings() {
  const { settings } = await chrome.storage.local.get({ settings: DEFAULT_SETTINGS });
  return { ...DEFAULT_SETTINGS, ...settings };
}

export async function saveSettings(settings) {
  const next = { ...DEFAULT_SETTINGS, ...settings };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export async function getLastJob() {
  const { lastJob } = await chrome.storage.local.get({ lastJob: null });
  return lastJob;
}

export async function saveLastJob(job) {
  await chrome.storage.local.set({ lastJob: job });
  return job;
}

export async function getPendingFill() {
  const { pendingFill } = await chrome.storage.local.get({ pendingFill: null });
  return pendingFill;
}

export async function savePendingFill(payload) {
  await chrome.storage.local.set({ pendingFill: payload });
  return payload;
}

export async function clearPendingFill() {
  await chrome.storage.local.remove("pendingFill");
}
