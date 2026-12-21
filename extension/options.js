const fields = ["apiUrl", "anonKey"];
chrome.storage.sync.get({ apiUrl: "", anonKey: "", liveWarnings: false }).then((values) => {
  for (const f of fields) document.getElementById(f).value = values[f];
  document.getElementById("liveWarnings").checked = values.liveWarnings;
});
document.getElementById("save").addEventListener("click", async () => {
  const status = document.getElementById("status");
  const apiUrl = document.getElementById("apiUrl").value.trim();
  if (apiUrl && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(apiUrl)) {
    status.textContent = "Use your Supabase project address, like https://abcd.supabase.co";
    return;
  }
  let liveWarnings = document.getElementById("liveWarnings").checked;
  if (liveWarnings) {
    // Must be asked from this click. Without it the extension can't see which site a tab is on.
    liveWarnings = await chrome.permissions.request({ origins: ["https://*/*", "http://*/*"] });
    document.getElementById("liveWarnings").checked = liveWarnings;
  } else {
    await chrome.permissions.remove({ origins: ["https://*/*", "http://*/*"] }).catch(() => undefined);
  }
  await chrome.storage.sync.set({ apiUrl, anonKey: document.getElementById("anonKey").value.trim(), liveWarnings });
  status.textContent = liveWarnings || !document.getElementById("liveWarnings").checked ? "Saved." : "Saved, but live warnings stay off because the permission wasn't given.";
});
