import { getAll, set } from "./lib/store.js";

const $ = (id) => document.getElementById(id);
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let state = null;

// ── Friction gate ──────────────────────────────────────────────────────────
function requireFriction(title) {
  const phrase = state.friction.phrase || "I choose distraction";
  return new Promise((resolve) => {
    $("overlay").classList.add("show");
    $("fricTitle").textContent = title;
    $("fricTarget").textContent = `Type: "${phrase}"`;
    $("fricInput").value = "";
    $("fricConfirm").disabled = true;
    let remain = Math.max(0, state.friction.delaySeconds || 0);
    $("fricCount").textContent = remain;

    const check = () => {
      $("fricConfirm").disabled = !(remain <= 0 && $("fricInput").value.trim() === phrase);
    };
    const timer = setInterval(() => {
      remain -= 1;
      $("fricCount").textContent = Math.max(0, remain);
      if (remain <= 0) clearInterval(timer);
      check();
    }, 1000);

    $("fricInput").oninput = check;
    check();

    const cleanup = (val) => {
      clearInterval(timer);
      $("overlay").classList.remove("show");
      $("fricInput").oninput = null;
      $("fricConfirm").onclick = null;
      $("fricCancel").onclick = null;
      resolve(val);
    };
    $("fricConfirm").onclick = () => cleanup(true);
    $("fricCancel").onclick = () => cleanup(false);
  });
}

function flash(id) {
  const el = $(id);
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 1200);
}

// ── Render ──────────────────────────────────────────────────────────────────
function buildDays() {
  const box = $("days");
  box.innerHTML = "";
  DAY_NAMES.forEach((name, i) => {
    const lab = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.dataset.day = i;
    cb.addEventListener("change", saveSchedule);
    lab.append(cb, document.createTextNode(name));
    box.appendChild(lab);
  });
}

function renderBlocklist() {
  const ul = $("list");
  ul.innerHTML = "";
  for (const d of state.blocklist) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = d;
    const btn = document.createElement("button");
    btn.className = "remove";
    btn.textContent = "Remove";
    btn.addEventListener("click", () => removeDomain(d));
    li.append(span, btn);
    ul.appendChild(li);
  }
  $("count").textContent = `${state.blocklist.length} site${state.blocklist.length === 1 ? "" : "s"} blocked`;
}

function renderStats() {
  const s = state.stats;
  $("streakNum").textContent = s.streak || 0;
  $("todayNum").textContent = s.today && s.today.day === new Date().toISOString().slice(0, 10) ? s.today.count : 0;
  const entries = Object.entries(s.perDomain || {});
  const total = entries.reduce((a, [, v]) => a + (v.blocked || 0), 0);
  $("totalNum").textContent = total;
  entries.sort((a, b) => (b[1].blocked || 0) - (a[1].blocked || 0));
  const top = entries.slice(0, 8);
  const max = top.length ? top[0][1].blocked : 1;
  const bars = $("bars");
  bars.innerHTML = "";
  for (const [d, v] of top) {
    const row = document.createElement("div");
    row.className = "bar-row";
    const name = document.createElement("div");
    name.className = "d";
    name.textContent = d;
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.width = `${Math.max(6, (v.blocked / max) * 240)}px`;
    const n = document.createElement("div");
    n.className = "n";
    n.textContent = v.blocked;
    row.append(name, bar, n);
    bars.appendChild(row);
  }
}

function render() {
  // AI
  $("apiKey").value = state.apiKey || "";
  $("model").value = state.model || "";
  $("planSummary").textContent = state.plan ? `Active plan: ${state.plan.summary}` : "No AI plan applied yet.";
  // blocking
  $("enabled").checked = state.enabled;
  $("blockHint").textContent = state.schedule.enabled
    ? "Controlled by your schedule below."
    : state.enabled ? "Active." : "Paused.";
  // modes
  $("hideShorts").checked = state.hideShorts;
  $("ytFeed").checked = state.distractionFree.youtubeFeed;
  $("socialFeeds").checked = state.distractionFree.socialFeeds;
  // schedule
  $("schedEnabled").checked = state.schedule.enabled;
  $("schedStart").value = state.schedule.start;
  $("schedEnd").value = state.schedule.end;
  document.querySelectorAll("#days input").forEach((cb) => {
    cb.checked = state.schedule.days.includes(+cb.dataset.day);
  });
  // pomodoro
  $("workMin").value = state.pomodoro.workMin;
  $("breakMin").value = state.pomodoro.breakMin;
  // redirect
  $("redirEnabled").checked = state.redirect.enabled;
  $("redirUrl").value = state.redirect.url;
  // friction
  $("fricDelay").value = state.friction.delaySeconds;
  $("fricPhrase").value = state.friction.phrase;
  // sync
  $("sync").checked = state.sync;
  // blocklist + stats
  renderBlocklist();
  renderStats();
}

// ── Actions ──────────────────────────────────────────────────────────────────
async function saveSchedule() {
  const days = [...document.querySelectorAll("#days input")].filter((c) => c.checked).map((c) => +c.dataset.day);
  await set({
    schedule: {
      ...state.schedule,
      enabled: $("schedEnabled").checked,
      days,
      start: $("schedStart").value || "09:00",
      end: $("schedEnd").value || "17:00"
    }
  });
}

function normalizeDomain(raw) {
  let d = raw.trim().toLowerCase();
  if (!d) return "";
  d = d.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].split("?")[0].split(":")[0];
  return d;
}

async function addDomain() {
  const d = normalizeDomain($("domainInput").value);
  if (!d) return;
  if (!state.blocklist.includes(d)) {
    await set({ blocklist: [...state.blocklist, d].sort() });
  }
  $("domainInput").value = "";
  $("domainInput").focus();
}

async function removeDomain(d) {
  const ok = await requireFriction(`Remove ${d} from your blocklist?`);
  if (!ok) return;
  await set({ blocklist: state.blocklist.filter((x) => x !== d) });
}

function wire() {
  $("openPlanner").addEventListener("click", async () => {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
  });

  $("saveKey").addEventListener("click", async () => {
    await set({ apiKey: $("apiKey").value.trim() });
    flash("keySaved");
  });
  $("model").addEventListener("change", () => set({ model: $("model").value.trim() }));

  $("enabled").addEventListener("change", async (e) => {
    if (!e.target.checked) {
      const ok = await requireFriction("Turn blocking OFF?");
      if (!ok) { e.target.checked = true; return; }
    }
    await set({ enabled: e.target.checked });
  });

  $("hideShorts").addEventListener("change", (e) => set({ hideShorts: e.target.checked }));
  $("ytFeed").addEventListener("change", (e) =>
    set({ distractionFree: { ...state.distractionFree, youtubeFeed: e.target.checked } }));
  $("socialFeeds").addEventListener("change", (e) =>
    set({ distractionFree: { ...state.distractionFree, socialFeeds: e.target.checked } }));

  $("schedEnabled").addEventListener("change", saveSchedule);
  $("schedStart").addEventListener("change", saveSchedule);
  $("schedEnd").addEventListener("change", saveSchedule);

  const savePomo = () => set({
    pomodoro: {
      ...state.pomodoro,
      workMin: Math.max(5, +$("workMin").value || 25),
      breakMin: Math.max(1, +$("breakMin").value || 5)
    }
  });
  $("workMin").addEventListener("change", savePomo);
  $("breakMin").addEventListener("change", savePomo);

  $("redirEnabled").addEventListener("change", (e) =>
    set({ redirect: { ...state.redirect, enabled: e.target.checked } }));
  $("saveRedir").addEventListener("click", async () => {
    await set({ redirect: { ...state.redirect, url: $("redirUrl").value.trim() } });
    flash("redirSaved");
  });

  $("saveFric").addEventListener("click", async () => {
    await set({
      friction: {
        delaySeconds: Math.max(0, +$("fricDelay").value || 0),
        phrase: $("fricPhrase").value.trim() || "I choose distraction"
      }
    });
    flash("fricSaved");
  });

  $("addBtn").addEventListener("click", addDomain);
  $("domainInput").addEventListener("keydown", (e) => { if (e.key === "Enter") addDomain(); });

  $("sync").addEventListener("change", (e) => set({ sync: e.target.checked }));
}

// ── Boot ─────────────────────────────────────────────────────────────────────
async function refresh() {
  state = await getAll();
  render();
}

chrome.storage.onChanged.addListener((_c, area) => { if (area === "local") refresh(); });

(async function init() {
  buildDays();
  wire();
  await refresh();
})();
