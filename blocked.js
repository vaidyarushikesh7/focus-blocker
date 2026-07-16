// Block page: report the block for stats, show the host + active goal, wire buttons.
const params = new URLSearchParams(location.search);
const host = params.get("host");

if (host) {
  document.getElementById("host").textContent = host;
  // Tell the service worker to count this blocked attempt.
  chrome.runtime.sendMessage({ type: "reportBlock", host });
}

// Show the user's current goal + a "go to your goal" button if a redirect URL is set.
chrome.storage.local.get(["goal", "redirect"]).then(({ goal, redirect }) => {
  if (goal && goal.text) {
    const el = document.getElementById("goal");
    const today = new Date().toISOString().slice(0, 10);
    const expired = goal.deadline && goal.deadline < today;
    if (expired) {
      el.innerHTML = `<small>Goal expired · ${escapeHtml(goal.deadline)}</small>${escapeHtml(goal.text)}`;
      el.style.opacity = "0.5";
    } else {
      el.innerHTML = "<small>Your goal</small>" + escapeHtml(goal.text);
    }
    el.style.display = "block";
  }
  if (redirect && redirect.url) {
    const btn = document.getElementById("goalBtn");
    btn.href = redirect.url;
    btn.style.display = "inline-block";
  }
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

document.getElementById("back").addEventListener("click", () => history.go(-2));
document.getElementById("manage").addEventListener("click", () => chrome.runtime.openOptionsPage());
