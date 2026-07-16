// Usage stats + focus streaks. DNR can't count (it's declarative), so the block
// page reports each block here; streaks are marked by completed Pomodoro work
// cycles and by surviving scheduled windows.

import { getAll, set } from "./store.js";

function dayStr(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

// Record one blocked navigation to `host`.
export async function reportBlocked(host) {
  if (!host) return;
  const { stats } = await getAll();
  const per = { ...stats.perDomain };
  const e = per[host] || { blocked: 0, lastAt: 0 };
  e.blocked += 1;
  e.lastAt = Date.now();
  per[host] = e;
  const today = dayStr();
  const todayCount = (stats.today && stats.today.day === today ? stats.today.count : 0) + 1;
  await set({ stats: { ...stats, perDomain: per, today: { day: today, count: todayCount } } });
}

// Mark today as a focus day and advance the streak (idempotent per day).
export async function markFocusDay() {
  const { stats } = await getAll();
  const today = dayStr();
  if (stats.lastFocusDay === today) return;
  const yesterday = dayStr(new Date(Date.now() - 86400000));
  const streak = stats.lastFocusDay === yesterday ? (stats.streak || 0) + 1 : 1;
  await set({ stats: { ...stats, streak, lastFocusDay: today } });
}
