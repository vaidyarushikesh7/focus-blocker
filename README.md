# Focus Blocker

A Chrome / Edge / Brave extension that defends your focus. Hard-blocks
distracting sites, kills infinite feeds, runs scheduled focus + Pomodoro, tracks
streaks, and, the headline feature, turns a **goal you type into an AI chatbot**
into an enforced focus plan.

## Install (load unpacked)

1. Open `chrome://extensions` (or `edge://`, `brave://`).
2. Turn on **Developer mode** (top-right).
3. **Load unpacked** → select this `focus-blocker` folder.
4. Pin it from the puzzle-piece icon.

If you previously loaded v1, hit **reload ↻** on the card, then refresh any open
YouTube/Reddit/X/Instagram/LinkedIn tabs.

## Features

| Area | What it does | Cost |
|------|--------------|------|
| **Hard blocking** | Redirects blocked domains to a block page (or your goal URL) | Free |
| **Hide YouTube Shorts** | Removes every Shorts entry point; `/shorts` → normal video | Free |
| **Distraction-free feeds** | Kills YouTube home feed + recommendations, and the feeds on Reddit, X, Instagram, LinkedIn | Free |
| **Scheduled focus hours** | Auto-blocks during chosen days + hours (via `chrome.alarms`) | Free |
| **Pomodoro** | Work/break cycles, toolbar badge countdown, blocking forced on during work | Free |
| **Unblock friction** | A wait + a typed phrase guards every weaken-protection action | Free |
| **Redirect to goal** | Bounce blocked sites to your todo/Notion/goal page | Free |
| **Stats + streaks** | Blocked-attempt counts per site, daily streak, dashboard | Free |
| **Cross-device sync** | Mirrors settings via your Chrome account (API key never syncs) | Free |
| **AI focus planner** | Tell it your goal + deadline → it builds & enforces a plan | Free* |

\* The AI runs on **OpenRouter** using a free model
(`nvidia/nemotron-3-ultra-550b-a55b:free`). $0 per call. You bring your own
OpenRouter key.

## Setting up the AI planner

1. Get a free key at [openrouter.ai](https://openrouter.ai) → **Keys**.
2. In OpenRouter **Settings → Privacy**, enable prompt logging (free models
   require it, else they 404).
3. Open the extension → **Settings** → paste the key into **OpenRouter API key**
   → Save. (The default model is already a free one; change it if you like.)
4. Click **Open planner** (Settings or popup) → the side panel opens → type your
   goal (e.g. "ship my SaaS MVP in 30 days"), set a deadline, hit **Build my
   plan** → review → **Apply & enforce**.

> The key lives only in this device's `chrome.storage.local`, it is **never**
> synced and never leaves your machine except in the call to OpenRouter.
> Free tier has rate caps (~20 req/min, a daily cap); plenty for planning.

If no key is set or the model misbehaves, the planner falls back to a
**deterministic template plan** so goal → plan never fails.

## How it works (architecture)

- **`chrome.storage`** is the single source of truth. `lib/store.js` wraps it
  and handles cross-device sync.
- **Blocking** = `declarativeNetRequest` dynamic rules built from your blocklist
  (`background.js`). Runs in the browser engine, so it's fast and doesn't snoop on page content.
- **Scheduling + Pomodoro** = `chrome.alarms` (the service worker is killed when
  idle, so timers can't be used). `lib/schedule.js`, `lib/pomodoro.js`.
- **Feed killers** = content scripts that toggle a class on `<html>`; CSS hides
  the feed (`youtube.*`, `df/*`).
- **Stats** = the block page reports each hit to the worker (`lib/stats.js`);
  DNR can't count on its own.
- **AI** = `lib/ai.js` calls OpenRouter with a forced `set_focus_plan` function
  call, then normalizes the result (incl. mapping any non-domain blocklist
  entries to real domains). The AI only *proposes* config; the deterministic
  engines *enforce* it after you Apply.

## File map

```
manifest.json            MV3 config
background.js            service worker: DNR, alarms, badge, stats, AI bridge
lib/store.js             storage + sync + defaults
lib/ai.js                OpenRouter call, plan schema, domain mapper, template fallback
lib/schedule.js          scheduled focus hours (alarms)
lib/pomodoro.js          pomodoro state machine (alarms + badge)
lib/stats.js             blocked counts + streaks
popup.html/js            quick actions + pomodoro + planner launcher
options.html/js          full control panel + dashboard + AI settings
sidepanel.html/js        AI chat planner
blocked.html/js          block page (reports stats, goal button)
youtube.css/js           Shorts + YouTube feed killer
df/*.css/js              Reddit / X / Instagram / LinkedIn feed killers
```

## Notes

- Master blocking on/off lives in **Settings** behind the friction gate by
  design. There is no one-click pause. Strictness is the point.
- Feed-killer selectors are best-effort; these sites change their DOM often. If a
  feed reappears after a site update, the selectors in `df/*.css` /
  `youtube.css` are where to tweak.
- This is a focus aid, not hard security: anyone reaching `chrome://extensions`
  can disable it. The friction gate raises the cost of impulse unblocks; it
  doesn't make it impossible.

## Why I built this

I kept losing hours to YouTube recommendations and Reddit scrolling between
deep-work blocks, and existing blockers either had no friction against turning
themselves off or had no way to turn a vague goal into an actual enforced
schedule. This does both, and it needs no backend, no account, and no paid API.

