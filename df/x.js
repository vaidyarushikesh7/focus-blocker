// X / Twitter feed killer. Toggles html.fb-df from distractionFree.socialFeeds.
const root = document.documentElement;
function apply(on) { root.classList.toggle("fb-df", !!on); }
chrome.storage.local.get("distractionFree").then((s) =>
  apply(s.distractionFree && s.distractionFree.socialFeeds)
);
chrome.storage.onChanged.addListener((c, area) => {
  if (area === "local" && c.distractionFree) {
    apply(c.distractionFree.newValue && c.distractionFree.newValue.socialFeeds);
  }
});
