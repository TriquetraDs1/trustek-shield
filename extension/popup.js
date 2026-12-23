const LABELS = {
  coordinated: ["Signs of coordinated reviews", "bad"],
  some_warning_signs: ["Some warning signs", "warn"],
  no_unusual_patterns: ["No unusual patterns (not a guarantee)", ""],
  too_little: ["Too little to judge", ""],
  job_scam: ["Job scam", "bad"],
};

const out = document.getElementById("out");
const button = document.getElementById("check");

function show(nodes) {
  out.replaceChildren(...nodes);
}
function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

button.addEventListener("click", async () => {
  button.disabled = true;
  show([el("p", { className: "muted", textContent: "Reading reviews…" })]);
  try {
    const { apiUrl, anonKey } = await chrome.storage.sync.get({ apiUrl: "", anonKey: "" });
    if (!apiUrl) throw new Error("Set the Trustek server address in Settings first.");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["extract.js"] });
    if (!result || (!result.reviews?.length && !result.text)) throw new Error("No reviews found on this page.");
    show([el("p", { className: "muted", textContent: result.reviews ? `Checking ${result.reviews.length} reviews…` : "Checking the reviews on this page…" })]);

    const response = await fetch(`${apiUrl.replace(/\/$/, "")}/functions/v1/check-reviews`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(anonKey ? { apikey: anonKey } : {}), ...(anonKey && anonKey.startsWith("eyJ") ? { authorization: `Bearer ${anonKey}` } : {}) },
      body: JSON.stringify({ ...result, source: "extension" }),
    });
    const report = await response.json();
    if (!response.ok) throw new Error(report.error || `The check failed (HTTP ${response.status}).`);

    const [label, tone] = LABELS[report.verdict] || [report.verdict, ""];
    const rating =
      report.rating.average != null
        ? `Rating ${report.rating.average}${report.rating.adjusted != null && report.rating.adjusted !== report.rating.average ? `, or ${report.rating.adjusted} without ${report.counts.flagged} suspicious` : ""}`
        : "";
    const findings = report.signals.filter((s) => s.status === "danger" || s.status === "warning").slice(0, 5);
    show([
      el("div", { className: `verdict ${tone}` }, [el("strong", { textContent: label }), el("span", { textContent: report.headline })]),
      el("p", { className: "muted small", textContent: `${report.counts.reviews} reviews checked. ${rating}` }),
      findings.length ? el("ul", {}, findings.map((s) => el("li", { textContent: s.summary }))) : el("span"),
    ]);
  } catch (error) {
    show([el("p", { className: "error", textContent: error.message || String(error) })]);
  } finally {
    button.disabled = false;
  }
});

// Live warning result for the current tab, if live warnings are on.
(async () => {
  const line = document.getElementById("site-status");
  const { liveWarnings } = await chrome.storage.sync.get({ liveWarnings: false });
  if (!liveWarnings) {
    line.textContent = "Live site warnings are off. Turn them on in Settings.";
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const stored = await chrome.storage.session.get(`tab:${tab.id}`).catch(() => ({}));
  const result = stored[`tab:${tab.id}`];
  if (!result) line.textContent = "No result for this page yet.";
  else line.textContent = result.status === "ok" ? `${result.domain} is not on any list we check. That doesn't prove it's safe.` : `${result.status === "danger" ? "Danger." : "Warning."} ${result.domain}: ${result.reason}${result.advisory ? ` ${result.advisory.text}.` : ""}`;
})();
