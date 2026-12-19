const fields = ["apiUrl", "anonKey"];
chrome.storage.sync.get({ apiUrl: "", anonKey: "" }).then((values) => {
  for (const f of fields) document.getElementById(f).value = values[f];
});
document.getElementById("save").addEventListener("click", async () => {
  const apiUrl = document.getElementById("apiUrl").value.trim();
  if (apiUrl && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(apiUrl)) {
    document.getElementById("status").textContent = "Use your Supabase project address, like https://abcd.supabase.co";
    return;
  }
  await chrome.storage.sync.set({ apiUrl, anonKey: document.getElementById("anonKey").value.trim() });
  document.getElementById("status").textContent = "Saved.";
});
