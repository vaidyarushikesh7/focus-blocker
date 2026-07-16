// Pomodoro engine. Phase transitions via chrome.alarms; badge refresh via a
// 1-minute periodic alarm. During work -> blocking forced on; during break ->
// relaxed (follows the schedule, else off). A completed work cycle marks a
// focus day for the streak.

import { getAll, set } from "./store.js";
import { computeInWindow } from "./schedule.js";
import { markFocusDay } from "./stats.js";

const PHASE_ALARM = "fb-pomodoro";
const BADGE_ALARM = "fb-badge";

async function relaxedEnabled() {
  const { schedule } = await getAll();
  const w = computeInWindow(schedule);
  return w === null ? false : w; // break: off unless a schedule window says on
}

export async function startPomodoro() {
  const { pomodoro } = await getAll();
  const endsAt = Date.now() + pomodoro.workMin * 60000;
  await set({
    pomodoro: { ...pomodoro, state: "work", phaseEndsAt: endsAt },
    enabled: true
  });
  chrome.alarms.create(PHASE_ALARM, { when: endsAt });
  chrome.alarms.create(BADGE_ALARM, { periodInMinutes: 1, when: Date.now() + 1000 });
  await updateBadge();
}

export async function stopPomodoro() {
  const { pomodoro } = await getAll();
  await set({ pomodoro: { ...pomodoro, state: "off", phaseEndsAt: 0 } });
  await chrome.alarms.clear(PHASE_ALARM);
  await chrome.alarms.clear(BADGE_ALARM);
  await chrome.action.setBadgeText({ text: "" });
  // hand control back to the schedule (or leave manual state)
  const enabled = await relaxedEnabled();
  const { schedule } = await getAll();
  if (schedule.enabled) await set({ enabled });
}

// Called when the phase alarm fires.
export async function advancePomodoro() {
  const { pomodoro } = await getAll();
  if (pomodoro.state === "off") return;
  const now = Date.now();

  if (pomodoro.state === "work") {
    await markFocusDay(); // a completed work cycle counts toward the streak
    const endsAt = now + pomodoro.breakMin * 60000;
    await set({
      pomodoro: { ...pomodoro, state: "break", phaseEndsAt: endsAt, cyclesDone: (pomodoro.cyclesDone || 0) + 1 },
      enabled: await relaxedEnabled()
    });
    chrome.alarms.create(PHASE_ALARM, { when: endsAt });
  } else {
    const endsAt = now + pomodoro.workMin * 60000;
    await set({
      pomodoro: { ...pomodoro, state: "work", phaseEndsAt: endsAt },
      enabled: true
    });
    chrome.alarms.create(PHASE_ALARM, { when: endsAt });
  }
  await updateBadge();
}

export async function updateBadge() {
  const { pomodoro } = await getAll();
  if (pomodoro.state === "off" || !pomodoro.phaseEndsAt) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }
  const remainMs = pomodoro.phaseEndsAt - Date.now();
  const remainMin = Math.max(0, Math.ceil(remainMs / 60000));
  await chrome.action.setBadgeBackgroundColor({
    color: pomodoro.state === "work" ? "#f85149" : "#3fb950"
  });
  await chrome.action.setBadgeText({ text: String(remainMin) });
}

export const POMODORO_PHASE_ALARM = PHASE_ALARM;
export const POMODORO_BADGE_ALARM = BADGE_ALARM;
