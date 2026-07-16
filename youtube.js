// YouTube focus tweaks: hide Shorts (hideShorts) and/or the home feed +
// recommendations (distractionFree.youtubeFeed). Toggles classes on <html>;
// CSS in youtube.css is gated on those classes. Runs at document_start.

const root = document.documentElement;
let hideShorts = true;
let hideFeed = false;

function applyClasses() {
  root.classList.toggle("fb-hide-shorts", hideShorts);
  root.classList.toggle("fb-hide-ytfeed", hideFeed);
}

// Turn /shorts/<id> into /watch?v=<id> so a stray Shorts link opens normally.
function redirectShorts() {
  if (!hideShorts) return;
  const m = location.pathname.match(/^\/shorts\/([\w-]{5,})/);
  if (m) location.replace(`${location.origin}/watch?v=${m[1]}`);
}

chrome.storage.local.get(["hideShorts", "distractionFree"]).then((s) => {
  hideShorts = s.hideShorts !== false;
  hideFeed = !!(s.distractionFree && s.distractionFree.youtubeFeed);
  applyClasses();
  redirectShorts();
});

applyClasses(); // apply defaults immediately to avoid a flash

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.hideShorts) hideShorts = changes.hideShorts.newValue !== false;
  if (changes.distractionFree) {
    hideFeed = !!(changes.distractionFree.newValue && changes.distractionFree.newValue.youtubeFeed);
  }
  applyClasses();
  redirectShorts();
});

// YouTube is an SPA, so catch in-app navigations.
document.addEventListener("yt-navigate-finish", redirectShorts, true);
window.addEventListener("yt-navigate-start", redirectShorts, true);
window.addEventListener("popstate", redirectShorts, true);
