// AI focus-planner. Talks to OpenRouter (OpenAI-compatible) and returns a
// structured FocusPlan. Includes a deterministic template fallback so the
// goal -> plan flow never hard-fails (no key, bad model output, network error).

export const FOCUS_PLAN_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "1-3 sentence plan summary." },
    blocklist: {
      type: "array",
      items: { type: "string" },
      description:
        "Bare domains to block, e.g. 'youtube.com', 'instagram.com'. " +
        "ONLY domains, never categories, never descriptions, never parentheses."
    },
    distractionFree: {
      type: "object",
      properties: {
        youtubeFeed: { type: "boolean" },
        socialFeeds: { type: "boolean" }
      }
    },
    schedule: {
      type: "object",
      description: "Daily focus window, or null.",
      properties: {
        days: { type: "array", items: { type: "integer" }, description: "0=Sun..6=Sat" },
        start: { type: "string", description: "HH:MM 24h" },
        end: { type: "string", description: "HH:MM 24h" }
      }
    },
    pomodoro: {
      type: "object",
      properties: {
        workMin: { type: "integer" },
        breakMin: { type: "integer" }
      }
    },
    milestones: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          dueDate: { type: "string", description: "YYYY-MM-DD" }
        }
      }
    }
  },
  required: ["summary", "blocklist"]
};

export const SYSTEM_PROMPT =
  "You are Focus Coach inside a website-blocking browser extension. The user " +
  "states a goal and a timeframe; you design a focus plan the extension will " +
  "enforce. Ask at most one clarifying question if the goal is truly vague, " +
  "otherwise produce the plan by calling set_focus_plan. CRITICAL: the " +
  "blocklist must contain ONLY bare domains (youtube.com, instagram.com, " +
  "netflix.com), never category names, never text in parentheses. Pick the " +
  "actual sites that would distract someone from THIS goal. Keep schedule and " +
  "pomodoro realistic. Derive milestones from the deadline.";

// Map distraction keywords -> concrete domains, used to repair any non-domain
// blocklist entries a model returns.
const KEYWORD_DOMAINS = {
  netflix: ["netflix.com"],
  hotstar: ["hotstar.com", "jiohotstar.com"],
  "prime video": ["primevideo.com"],
  disney: ["disneyplus.com"],
  hulu: ["hulu.com"],
  youtube: ["youtube.com"],
  twitch: ["twitch.tv"],
  instagram: ["instagram.com"],
  facebook: ["facebook.com"],
  twitter: ["x.com", "twitter.com"],
  " x ": ["x.com"],
  tiktok: ["tiktok.com"],
  reddit: ["reddit.com"],
  linkedin: ["linkedin.com"],
  "hacker news": ["news.ycombinator.com"],
  techcrunch: ["techcrunch.com"],
  discord: ["discord.com"],
  whatsapp: ["web.whatsapp.com"],
  telegram: ["web.telegram.org"],
  slack: ["slack.com"],
  amazon: ["amazon.com", "amazon.in"],
  shopping: ["amazon.com", "flipkart.com"],
  "social media": ["x.com", "instagram.com", "facebook.com", "tiktok.com", "linkedin.com"],
  news: ["news.ycombinator.com", "techcrunch.com", "reddit.com"]
};

const DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

// Turn a messy blocklist (may contain phrases) into clean, deduped domains.
export function normalizeBlocklist(list) {
  const out = new Set();
  for (let raw of list || []) {
    if (typeof raw !== "string") continue;
    let s = raw.trim().toLowerCase();
    // strip protocol / path / www
    s = s.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
    if (DOMAIN_RE.test(s) && !s.includes(" ")) {
      out.add(s);
      continue;
    }
    // not a domain, map keywords found inside the phrase
    const padded = ` ${s} `;
    for (const [kw, domains] of Object.entries(KEYWORD_DOMAINS)) {
      if (padded.includes(kw)) domains.forEach((d) => out.add(d));
    }
  }
  return [...out];
}

// Normalize a raw plan object from the model into the extension's shape.
export function normalizePlan(raw) {
  if (!raw || typeof raw !== "object") return null;
  const p = {
    summary: String(raw.summary || "Focus plan"),
    blocklist: normalizeBlocklist(raw.blocklist),
    distractionFree: {
      youtubeFeed: !!(raw.distractionFree && raw.distractionFree.youtubeFeed),
      socialFeeds: !!(raw.distractionFree && raw.distractionFree.socialFeeds)
    },
    schedule: null,
    pomodoro: null,
    milestones: []
  };
  if (raw.schedule && Array.isArray(raw.schedule.days) && raw.schedule.start && raw.schedule.end) {
    p.schedule = {
      days: raw.schedule.days.filter((d) => d >= 0 && d <= 6),
      start: raw.schedule.start,
      end: raw.schedule.end
    };
  }
  if (raw.pomodoro && raw.pomodoro.workMin) {
    p.pomodoro = {
      workMin: Math.max(5, parseInt(raw.pomodoro.workMin, 10) || 25),
      breakMin: Math.max(1, parseInt(raw.pomodoro.breakMin, 10) || 5)
    };
  }
  if (Array.isArray(raw.milestones)) {
    p.milestones = raw.milestones
      .filter((m) => m && m.text)
      .map((m) => ({ text: String(m.text), dueDate: m.dueDate || "" }));
  }
  return p;
}

// Call OpenRouter. `force` true => require the set_focus_plan tool call.
// Returns { text, plan }: text is any assistant prose, plan is normalized or null.
export async function callOpenRouter({ apiKey, model, messages, force }) {
  const body = {
    model,
    max_tokens: 1200,
    messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
    tools: [
      {
        type: "function",
        function: {
          name: "set_focus_plan",
          description: "Submit the structured focus plan for the user's goal.",
          parameters: FOCUS_PLAN_SCHEMA
        }
      }
    ],
    tool_choice: force
      ? { type: "function", function: { name: "set_focus_plan" } }
      : "auto"
  };

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
      "x-title": "Focus Blocker"
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`OpenRouter ${res.status}: ${detail.slice(0, 300)}`);
  }

  const data = await res.json();
  const msg = data.choices && data.choices[0] && data.choices[0].message;
  if (!msg) throw new Error("Empty response from model.");

  let plan = null;
  const call = msg.tool_calls && msg.tool_calls[0];
  if (call && call.function && call.function.name === "set_focus_plan") {
    try {
      plan = normalizePlan(JSON.parse(call.function.arguments));
    } catch (e) {
      plan = null; // malformed args -> caller may fall back to template
    }
  }
  return { text: msg.content || "", plan };
}

// ── Deterministic fallback (no key / bad output) ───────────────────────────
// Build a sensible plan from a goal string + optional deadline (YYYY-MM-DD).
export function templatePlan(goal, deadline) {
  const g = (goal || "").toLowerCase();
  // Always block entertainment; block social unless the goal is social-media work.
  const entertainment = [
    "netflix.com", "hotstar.com", "primevideo.com", "disneyplus.com",
    "hulu.com", "youtube.com", "twitch.tv"
  ];
  const social = ["instagram.com", "facebook.com", "x.com", "twitter.com", "reddit.com", "tiktok.com"];
  const socialIsWork = /(social|content|instagram|marketing|influencer|creator)/.test(g);
  const blocklist = socialIsWork ? entertainment : [...entertainment, ...social];

  // Milestones: split the timeframe into 4 checkpoints.
  const milestones = [];
  if (deadline) {
    const end = new Date(deadline);
    const now = new Date();
    const span = Math.max(1, end - now);
    const labels = ["Foundation", "Core build", "Polish & test", "Ship"];
    for (let i = 1; i <= 4; i++) {
      const d = new Date(now.getTime() + (span * i) / 4);
      milestones.push({ text: labels[i - 1], dueDate: d.toISOString().slice(0, 10) });
    }
  }

  return {
    summary:
      `Focus plan for: ${goal || "your goal"}${deadline ? ` (by ${deadline})` : ""}. ` +
      `Entertainment${socialIsWork ? "" : " and social media"} blocked during work hours; ` +
      `25/5 Pomodoro; distraction-free feeds on.`,
    blocklist,
    distractionFree: { youtubeFeed: true, socialFeeds: true },
    schedule: { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" },
    pomodoro: { workMin: 25, breakMin: 5 },
    milestones
  };
}
