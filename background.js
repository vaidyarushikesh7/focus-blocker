// Focus Blocker service worker (ES module).
// Owns: DNR block rules, scheduled-focus + Pomodoro alarms, the toolbar badge,
// stats reporting, and the AI planner bridge to OpenRouter.

import { getAll, set, seedDefaults, pullSync } from "./lib/store.js";
import {
  ensureScheduleAlarm,
  applyScheduleState,
  SCHEDULE_ALARM
} from "./lib/schedule.js";
import {
  startPomodoro,
  stopPomodoro,
  advancePomodoro,
  updateBadge,
  POMODORO_PHASE_ALARM,
  POMODORO_BADGE_ALARM
} from "./lib/pomodoro.js";
import { reportBlocked } from "./lib/stats.js";
import { callOpenRouter, templatePlan } from "./lib/ai.js";

// ── DNR block rules ────────────────────────────────────────────────────────
function buildRules(blocklist, redirect) {
  const external = redirect && redirect.enabled && /^https?:\/\//.test(redirect.url || "");
  return blocklist.map((domain, i) => ({
    id: i + 1,
    priority: 1,
    action: {
      type: "redirect",
      redirect: external
        ? { url: redirect.url }
        : { extensionPath: `/blocked.html?host=${encodeURIComponent(domain)}` }
    },
    condition: { urlFilter: `||${domain}^`, resourceTypes: ["main_frame"] }
  }));
}

async function rebuildRules() {
  const { blocklist, enabled, redirect } = await getAll();
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);
  const addRules = enabled ? buildRules(blocklist, redirect) : [];
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
}

// ── Lifecycle ──────────────────────────────────────────────────────────────
async function bootstrap() {
  await seedDefaults();
  await pullSync();
  const { schedule } = await getAll();
  await applyScheduleState(schedule); // schedule owns `enabled` when on
  await ensureScheduleAlarm(schedule);
  await rebuildRules();
  await updateBadge();
}

chrome.runtime.onInstalled.addListener(bootstrap);
chrome.runtime.onStartup.addListener(bootstrap);

// ── React to state changes ───────────────────────────────────────────────
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  if (changes.blocklist || changes.enabled || changes.redirect) {
    await rebuildRules();
  }
  if (changes.schedule) {
    const { schedule } = await getAll();
    await ensureScheduleAlarm(schedule);
    await applyScheduleState(schedule);
  }
  if (changes.pomodoro) {
    await updateBadge();
  }
});

// ── Alarms ───────────────────────────────────────────────────────────────
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === SCHEDULE_ALARM) {
    const { schedule } = await getAll();
    await applyScheduleState(schedule);
    await ensureScheduleAlarm(schedule); // schedule the next flip
  } else if (alarm.name === POMODORO_PHASE_ALARM) {
    await advancePomodoro();
  } else if (alarm.name === POMODORO_BADGE_ALARM) {
    await updateBadge();
  }
});

// ── Messages (from popup / options / side panel / block page) ──────────────
async function handle(msg) {
  switch (msg.type) {
    case "reportBlock":
      await reportBlocked(msg.host);
      return { ok: true };

    case "startPomodoro":
      await startPomodoro();
      return { ok: true };

    case "stopPomodoro":
      await stopPomodoro();
      return { ok: true };

    case "aiPlan": {
      const { apiKey, model } = await getAll();
      if (!apiKey) return { error: "no-key" };
      try {
        const result = await callOpenRouter({
          apiKey,
          model,
          messages: msg.messages,
          force: !!msg.force
        });
        return result; // { text, plan }
      } catch (e) {
        return { error: String(e.message || e) };
      }
    }

    case "templatePlan":
      return { plan: templatePlan(msg.goal, msg.deadline) };

    default:
      return { error: "unknown-message" };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handle(msg).then(sendResponse);
  return true; // async response
});
