// Central storage layer. Single source of truth = chrome.storage.local.
// When `sync` is on, the syncable subset is mirrored to chrome.storage.sync so
// settings follow the user across devices. The API key is NEVER synced.

export const DEFAULT_BLOCKLIST = [
  "netflix.com",
  "hotstar.com",
  "jiohotstar.com",
  "jiocinema.com",
  "primevideo.com",
  "disneyplus.com",
  "hulu.com",
  "hbomax.com",
  "max.com",
  "sonyliv.com",
  "zee5.com",
  "voot.com",
  "mxplayer.in",
  "twitch.tv",
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "reddit.com",
  "tiktok.com"
];

export const DEFAULTS = {
  enabled: true,
  blocklist: DEFAULT_BLOCKLIST,
  hideShorts: true,
  distractionFree: { youtubeFeed: false, socialFeeds: false },
  schedule: { enabled: false, days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" },
  pomodoro: { workMin: 25, breakMin: 5, state: "off", phaseEndsAt: 0, cyclesDone: 0 },
  friction: { delaySeconds: 15, phrase: "I choose distraction" },
  redirect: { enabled: false, url: "" },
  stats: { perDomain: {}, streak: 0, lastFocusDay: "", today: { day: "", count: 0 } },
  goal: null,
  plan: null,
  apiKey: "",
  model: "nvidia/nemotron-3-ultra-550b-a55b:free",
  sync: false
};

// Settings that travel across devices. Excludes runtime state (enabled,
// pomodoro), device-local stats, and the secret apiKey.
export const SYNCABLE = [
  "blocklist",
  "hideShorts",
  "distractionFree",
  "schedule",
  "friction",
  "redirect",
  "model",
  "goal",
  "plan",
  "sync"
];

// Read the full state, filling any missing key from DEFAULTS.
export async function getAll() {
  const local = await chrome.storage.local.get(null);
  const state = { ...DEFAULTS, ...local };
  // Deep-fill nested objects so a partial stored object still has all fields.
  for (const k of ["distractionFree", "schedule", "pomodoro", "friction", "redirect", "stats"]) {
    state[k] = { ...DEFAULTS[k], ...(local[k] || {}) };
  }
  return state;
}

export async function get(key) {
  const all = await getAll();
  return all[key];
}

// Write keys to local; mirror syncable keys to sync when sync is on.
export async function set(patch) {
  await chrome.storage.local.set(patch);
  const all = await getAll();
  if (all.sync) {
    const mirror = {};
    for (const k of SYNCABLE) {
      if (k in patch) mirror[k] = patch[k];
    }
    if (Object.keys(mirror).length) {
      try {
        await chrome.storage.sync.set(mirror);
      } catch (e) {
        // sync quota or unavailable, local still holds the truth
        console.warn("sync mirror failed:", e);
      }
    }
  }
}

// On startup, if sync is on, pull the syncable subset from sync into local so
// changes made on other devices propagate here (sync wins for settings).
export async function pullSync() {
  const localSync = (await chrome.storage.local.get("sync")).sync;
  if (!localSync) return;
  try {
    const remote = await chrome.storage.sync.get(SYNCABLE);
    if (remote && Object.keys(remote).length) {
      await chrome.storage.local.set(remote);
    }
  } catch (e) {
    console.warn("sync pull failed:", e);
  }
}

// Seed defaults for any key not yet present (first install / upgrade).
export async function seedDefaults() {
  const local = await chrome.storage.local.get(null);
  const patch = {};
  for (const [k, v] of Object.entries(DEFAULTS)) {
    if (!(k in local)) patch[k] = v;
  }
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
}
