// Scheduled focus hours. Driven by chrome.alarms (the service worker is killed
// when idle, so timers can't be used). When schedule.enabled, the schedule owns
// the `enabled` flag: blocking is on inside the window, off outside.

import { set } from "./store.js";

const ALARM = "fb-schedule";

function toMin(hhmm) {
  const [h, m] = (hhmm || "0:0").split(":").map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

// null = schedule has no opinion (disabled); true/false = should blocking be on.
export function computeInWindow(schedule, now = new Date()) {
  if (!schedule || !schedule.enabled) return null;
  const day = now.getDay(); // 0=Sun
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = toMin(schedule.start);
  const end = toMin(schedule.end);
  const days = schedule.days || [];

  if (start <= end) {
    return days.includes(day) && cur >= start && cur < end;
  }
  // overnight window (e.g. 22:00 -> 06:00)
  if (cur >= start) return days.includes(day);
  const prev = (day + 6) % 7;
  return cur < end && days.includes(prev);
}

// Next timestamp at which the window state flips (for the next alarm).
export function nextBoundary(schedule, now = new Date()) {
  if (!schedule || !schedule.enabled || !(schedule.days || []).length) return null;
  const start = toMin(schedule.start);
  const end = toMin(schedule.end);
  const candidates = [];
  for (let d = 0; d <= 8; d++) {
    const base = new Date(now);
    base.setDate(now.getDate() + d);
    const day = base.getDay();
    if (!schedule.days.includes(day)) continue;
    for (const mins of [start, end]) {
      const t = new Date(base);
      t.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
      if (t.getTime() > now.getTime() + 1000) candidates.push(t.getTime());
    }
  }
  if (!candidates.length) return null;
  return Math.min(...candidates);
}

// (Re)create the schedule alarm for the next boundary.
export async function ensureScheduleAlarm(schedule) {
  await chrome.alarms.clear(ALARM);
  const when = nextBoundary(schedule);
  if (when) chrome.alarms.create(ALARM, { when });
}

// Apply the current window state to `enabled` (no-op when schedule is off).
export async function applyScheduleState(schedule) {
  const inWindow = computeInWindow(schedule);
  if (inWindow === null) return;
  await set({ enabled: inWindow });
}

export const SCHEDULE_ALARM = ALARM;
