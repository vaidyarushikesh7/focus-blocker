import { getAll, set } from "./lib/store.js";

const $ = (id) => document.getElementById(id);
let state = null;

function fmt(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function render() {
  // status line + dot
  let status;
  if (state.pomodoro.state !== "off") status = state.pomodoro.state === "work" ? "Focusing" : "Break";
  else if (state.schedule.enabled) status = state.enabled ? "Scheduled" : "Off schedule";
  else status = state.enabled ? "Protected" : "Off";
  $("status").textContent = status;

  const dot = $("statusDot");
  if (dot) dot.className = "status-dot" + (state.enabled || state.pomodoro.state === "work" ? " on" : "");

  // pomodoro card
  const p = state.pomodoro;
  if (p.state === "off") {
    $("pomoPhase").textContent = "Pomodoro";
    $("pomoTime").textContent = `${p.workMin}:00`;
    $("pomoBtn").textContent = "Start Pomodoro";
    $("pomoBtn").classList.remove("stop");
  } else {
    $("pomoPhase").textContent = p.state === "work" ? "Work" : "Break";
    $("pomoTime").textContent = fmt(p.phaseEndsAt - Date.now());
    $("pomoBtn").textContent = "Stop";
    $("pomoBtn").classList.add("stop");
  }

  // ring progress
  const ring = $("pomoRing");
  if (ring) {
    const circ = 276.46;
    if (p.state !== "off" && p.phaseEndsAt) {
      const totalMs = (p.state === "work" ? p.workMin : p.breakMin) * 60000;
      const remMs = Math.max(0, p.phaseEndsAt - Date.now());
      const done = Math.min(1, (totalMs - remMs) / totalMs);
      ring.style.strokeDashoffset = String(circ * (1 - done));
      ring.className = "ring-progress" + (p.state === "break" ? " break-phase" : "");
    } else {
      ring.style.strokeDashoffset = String(circ);
      ring.className = "ring-progress";
    }
  }

  // goal countdown bar
  const g = state.goal;
  const bar = $("goalBar");
  if (g && g.text) {
    const short = g.text.length > 36 ? g.text.slice(0, 36) + "…" : g.text;
    $("goalBarText").textContent = short;
    const cd = $("goalBarCountdown");
    if (g.deadline) {
      const today = new Date().toISOString().slice(0, 10);
      if (g.deadline < today) {
        cd.textContent = "Expired";
        cd.className = "goal-bar-countdown expired";
      } else {
        const msLeft = new Date(g.deadline).getTime() + 86400000 - Date.now();
        const daysLeft = Math.ceil(msLeft / 86400000);
        cd.textContent = daysLeft === 1 ? "1d left" : `${daysLeft}d left`;
        cd.className = "goal-bar-countdown";
      }
    } else {
      cd.textContent = "";
      cd.className = "goal-bar-countdown";
    }
    bar.style.display = "flex";
  } else {
    bar.style.display = "none";
  }

  $("hideShorts").checked = state.hideShorts;
  $("ytFeed").checked = state.distractionFree.youtubeFeed;
  $("socialFeeds").checked = state.distractionFree.socialFeeds;
}

async function refresh() {
  state = await getAll();
  render();
}

$("pomoBtn").addEventListener("click", async () => {
  const type = state.pomodoro.state === "off" ? "startPomodoro" : "stopPomodoro";
  await chrome.runtime.sendMessage({ type });
  setTimeout(refresh, 150);
});

$("hideShorts").addEventListener("change", (e) => set({ hideShorts: e.target.checked }));
$("ytFeed").addEventListener("change", (e) =>
  set({ distractionFree: { ...state.distractionFree, youtubeFeed: e.target.checked } }));
$("socialFeeds").addEventListener("change", (e) =>
  set({ distractionFree: { ...state.distractionFree, socialFeeds: e.target.checked } }));

$("planner").addEventListener("click", async () => {
  const win = await chrome.windows.getCurrent();
  await chrome.sidePanel.open({ windowId: win.id });
  window.close();
});
$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());

chrome.storage.onChanged.addListener((_c, area) => { if (area === "local") refresh(); });
// live-tick the pomodoro clock while the popup is open
setInterval(() => { if (state && state.pomodoro.state !== "off") render(); }, 1000);

refresh();
