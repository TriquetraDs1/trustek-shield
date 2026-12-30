// Live warnings: when you open a site, its domain (never the full address) is checked against Trustek's
// blocklist, lookalike spellings and Google's threat lists. Off until you turn it on in Settings.
const CACHE_HOURS = 12;
// Names and addresses inside a home or company network are nobody else's business, so they are never sent.
const SKIP = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|[^.]+$|.*\.(local|localhost|internal|intranet|corp|home|lan|private|test)$)/;

async function settings() {
  return chrome.storage.sync.get({ apiUrl: "", anonKey: "", liveWarnings: false });
}

function domainOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (SKIP.test(u.hostname)) return null;
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// Google's warnings may only be repeated until the time Google gives.
const expired = (result) => Boolean(result.advisory?.expiresAt) && Date.parse(result.advisory.expiresAt) <= Date.now();

async function check(domain, { apiUrl, anonKey }) {
  const key = `quick:${domain}`;
  const cached = (await chrome.storage.local.get(key))[key];
  if (cached && Date.now() - cached.at < CACHE_HOURS * 3600_000 && !expired(cached.result)) return cached.result;
  const response = await fetch(`${apiUrl.replace(/\/$/, "")}/functions/v1/site`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(anonKey ? { apikey: anonKey } : {}), ...(anonKey && anonKey.startsWith("eyJ") ? { authorization: `Bearer ${anonKey}` } : {}) },
    body: JSON.stringify({ action: "quick", domain }),
  });
  if (!response.ok) return null;
  const result = await response.json();
  await chrome.storage.local.set({ [key]: { at: Date.now(), result } });
  return result;
}

// Runs inside the page: a bar across the top that the person can close.
function showBanner(status, reason, advisory) {
  if (document.getElementById("trustek-shield-banner")) return;
  const bar = document.createElement("div");
  bar.id = "trustek-shield-banner";
  bar.setAttribute("role", "alert");
  bar.style.cssText = `position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:12px 16px;font:15px/1.4 system-ui,sans-serif;color:#fff;background:${status === "danger" ? "#b91c1c" : "#b45309"};box-shadow:0 2px 8px rgba(0,0,0,.3);display:flex;gap:12px;align-items:center`;
  const text = document.createElement("div");
  text.style.flex = "1";
  const title = document.createElement("strong");
  title.textContent = status === "danger" ? "Trustek Shield: this site is likely dangerous. " : "Trustek Shield: be careful on this site. ";
  text.append(title, document.createTextNode(reason + " Don't enter passwords, OTPs or card details."));
  if (advisory) {
    const credit = document.createElement("a");
    credit.href = advisory.url;
    credit.target = "_blank";
    credit.rel = "noreferrer noopener";
    credit.textContent = advisory.text;
    credit.style.cssText = "color:#fff;text-decoration:underline";
    text.append(" ", credit);
  }
  const close = document.createElement("button");
  close.textContent = "Close";
  close.style.cssText = "background:rgba(255,255,255,.2);color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer";
  close.onclick = () => bar.remove();
  bar.append(text, close);
  document.documentElement.append(bar);
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== "complete" || !tab.url) return;
  const config = await settings();
  if (!config.liveWarnings || !config.apiUrl) return;
  const domain = domainOf(tab.url);
  if (!domain) return;
  const result = await check(domain, config).catch(() => null);
  if (!result) return;
  await chrome.storage.session.set({ [`tab:${tabId}`]: result }).catch(() => undefined);
  if (result.status === "ok") {
    await chrome.action.setBadgeText({ tabId, text: "" });
    return;
  }
  await chrome.action.setBadgeBackgroundColor({ tabId, color: result.status === "danger" ? "#b91c1c" : "#d97706" });
  await chrome.action.setBadgeText({ tabId, text: "!" });
  await chrome.scripting.executeScript({ target: { tabId }, func: showBanner, args: [result.status, result.reason, result.advisory ?? null] }).catch(() => undefined);
});
