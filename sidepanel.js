import { getAll, set } from "./lib/store.js";

const $ = (id) => document.getElementById(id);
const thread = $("thread");
const CHAT_KEY = "chat";

// Persisted transcript: array of items {t:'b',role,text} | {t:'plan',plan,deadline}
let items = [];
let lastGoal = "";
const conversation = []; // {role,content} for the API (derived from bubbles)

const GREETING =
  "What are you working toward? Tell me the goal and when it's due, and I'll build a focus plan and lock down the sites that get in the way.";

function save() {
  chrome.storage.local.set({
    [CHAT_KEY]: { items: items.slice(-120), lastGoal, deadline: $("deadline").value || "" }
  });
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ── DOM builders (no persistence) ──────────────────────────────────────────
function bubbleEl(role, text) {
  const el = document.createElement("div");
  el.className = "bubble " + (role === "user" ? "user" : role === "system" ? "sys" : "bot");
  el.textContent = text;
  thread.appendChild(el);
  thread.scrollTop = thread.scrollHeight;
  return el;
}

function planCardEl(plan, dl) {
  const card = document.createElement("div");
  card.className = "plan";
  const chips = (plan.blocklist || []).map((d) => `<span class="chip">${escape(d)}</span>`).join("");
  const ms = (plan.milestones || [])
    .map((m) => `<li>${escape(m.text)}${m.dueDate ? ` (<span style="color:var(--muted)">${escape(m.dueDate)}</span>)` : ""}</li>`)
    .join("");
  const sched = plan.schedule
    ? `${plan.schedule.start}–${plan.schedule.end}, ${(plan.schedule.days || []).map((d) => ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d]).join(" ")}`
    : "none";
  const pomo = plan.pomodoro ? `${plan.pomodoro.workMin}/${plan.pomodoro.breakMin} min` : "default";

  card.innerHTML = `
    <h3>Your focus plan</h3>
    <div class="summary">${escape(plan.summary || "")}</div>
    <h4>Block these</h4><div class="chips">${chips || '<span class="chip">none</span>'}</div>
    <h4>Distraction-free</h4>
    <div class="meta">YouTube feed: ${plan.distractionFree && plan.distractionFree.youtubeFeed ? "off" : "none"} ·
      Social feeds: ${plan.distractionFree && plan.distractionFree.socialFeeds ? "off" : "none"}</div>
    <h4>Schedule</h4><div class="meta">${sched}</div>
    <h4>Pomodoro</h4><div class="meta">${pomo}</div>
    ${ms ? `<h4>Milestones</h4><ul>${ms}</ul>` : ""}
    <button class="ok apply">Apply &amp; enforce this plan</button>
  `;
  card.querySelector(".apply").addEventListener("click", () => applyPlan(plan, dl, card));
  thread.appendChild(card);
  thread.scrollTop = thread.scrollHeight;
  return card;
}

// ── Persisting wrappers ─────────────────────────────────────────────────────
function pushBubble(role, text, { persist = true } = {}) {
  const el = bubbleEl(role, text);
  if (persist) {
    items.push({ t: "b", role, text });
    if (role === "user" || role === "bot") {
      conversation.push({ role: role === "user" ? "user" : "assistant", content: text });
    }
    save();
  }
  return el;
}

function pushPlan(plan, dl) {
  planCardEl(plan, dl);
  items.push({ t: "plan", plan, deadline: dl });
  save();
}

function deadline() {
  return $("deadline").value || "";
}

// ── Apply ────────────────────────────────────────────────────────────────────
async function applyPlan(plan, dl, card) {
  const cur = await getAll();
  const merged = [...new Set([...cur.blocklist, ...(plan.blocklist || [])])].sort();
  const patch = {
    blocklist: merged,
    distractionFree: { ...cur.distractionFree, ...(plan.distractionFree || {}) },
    plan,
    goal: { text: lastGoal || plan.summary, deadline: dl, createdAt: Date.now() }
  };
  if (plan.schedule) patch.schedule = { ...cur.schedule, ...plan.schedule, enabled: true };
  if (plan.pomodoro) patch.pomodoro = { ...cur.pomodoro, workMin: plan.pomodoro.workMin, breakMin: plan.pomodoro.breakMin };
  await set(patch);
  const btn = card.querySelector(".apply");
  btn.textContent = "✓ Enforced, go focus";
  btn.disabled = true;
  pushBubble("system", "Plan applied. Blocklist, feeds, schedule and Pomodoro are now set.");
}

function templateFallback() {
  pushBubble("system", "Building a plan without AI…");
  chrome.runtime.sendMessage({ type: "templatePlan", goal: lastGoal, deadline: deadline() }, (res) => {
    if (res && res.plan) pushPlan(res.plan, deadline());
  });
}

async function callAI(force) {
  const typing = pushBubble("bot", "…thinking", { persist: false });
  const res = await chrome.runtime.sendMessage({ type: "aiPlan", messages: conversation, force });
  typing.remove();

  if (!res || res.error) {
    if (res && res.error === "no-key") {
      pushBubble("system", "No OpenRouter key set. Add one in Settings, or use a template plan.");
    } else {
      pushBubble("system", `AI error: ${res ? res.error : "unknown"}. Falling back to a template plan.`);
    }
    templateFallback();
    return;
  }
  if (res.text) pushBubble("bot", res.text);
  if (res.plan) {
    pushPlan(res.plan, deadline());
  } else if (force) {
    pushBubble("system", "Model didn't return a usable plan. Using a template instead.");
    templateFallback();
  }
}

function sendUser(force) {
  const text = $("input").value.trim();
  if (text) {
    pushBubble("user", text);
    lastGoal = text;
    $("input").value = "";
    save();
  } else if (!conversation.length) {
    pushBubble("system", "Type your goal first.");
    return;
  }
  callAI(force);
}

function clearChat() {
  items = [];
  lastGoal = "";
  conversation.length = 0;
  thread.innerHTML = "";
  chrome.storage.local.remove(CHAT_KEY);
  pushBubble("bot", GREETING);
}

// ── Events ───────────────────────────────────────────────────────────────────
$("send").addEventListener("click", () => sendUser(false));
$("build").addEventListener("click", () => sendUser(true));
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendUser(false); }
});
$("deadline").addEventListener("change", save);
$("clear").addEventListener("click", clearChat);

// ── Restore on open ──────────────────────────────────────────────────────────
(async function init() {
  const stored = (await chrome.storage.local.get(CHAT_KEY))[CHAT_KEY];
  if (stored && Array.isArray(stored.items) && stored.items.length) {
    items = stored.items;
    lastGoal = stored.lastGoal || "";
    if (stored.deadline) $("deadline").value = stored.deadline;
    for (const it of items) {
      if (it.t === "b") {
        bubbleEl(it.role, it.text);
        if (it.role === "user" || it.role === "bot") {
          conversation.push({ role: it.role === "user" ? "user" : "assistant", content: it.text });
        }
      } else if (it.t === "plan") {
        planCardEl(it.plan, it.deadline);
      }
    }
  } else {
    pushBubble("bot", GREETING);
  }

  // Notify if the stored goal's deadline has already passed.
  const { goal } = await chrome.storage.local.get("goal");
  if (goal && goal.deadline) {
    const today = new Date().toISOString().slice(0, 10);
    if (goal.deadline < today) {
      pushBubble(
        "system",
        `Your goal deadline (${goal.deadline}) has passed. Hit Clear to set a new one.`,
        { persist: false }
      );
    }
  }
})();
