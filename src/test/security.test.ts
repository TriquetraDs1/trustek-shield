/** Attacks that once worked, or would if a rule below were dropped. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { callerNetwork, sameSecret } from "../../supabase/functions/_shared/caller.ts";
import { extractUpiIds } from "../../supabase/functions/_shared/message/identifiers.ts";
import { exampleWords } from "../../supabase/functions/_shared/message/examples.ts";
import { runEmailCheck, runMessageCheck } from "../../supabase/functions/_shared/message/index.ts";
import { faviconSignal, faviconUrl } from "../../supabase/functions/_shared/scan/checks/favicon.ts";
import { contentSignals, fetchPage } from "../../supabase/functions/_shared/scan/checks/page.ts";
import { fetchPublic, isPrivateIp, readCapped } from "../../supabase/functions/_shared/scan/net.ts";

const dns = (ip: string) => new Response(JSON.stringify({ Status: 0, Answer: [{ name: "x", type: ip.includes(":") ? 28 : 1, data: ip }] }));
/** Every name leads to a public address, except inside.example. Pages come from the list. */
function web(pages: Record<string, () => Response>) {
  const opened: string[] = [];
  const fetchFn = async (url: string) => {
    if (url.startsWith("https://dns.google/")) return dns(url.includes("name=inside.example") ? "10.0.0.5" : "93.184.216.34");
    opened.push(url);
    return pages[url]?.() ?? new Response("", { status: 404 });
  };
  return { fetchFn, opened };
}
const redirect = (location: string) => () => new Response(null, { status: 302, headers: { location } });

describe("addresses inside a private network", () => {
  it("are recognised however they are written", () => {
    const hosts = ["127.0.0.1", "10.1.2.3", "169.254.169.254", "[::1]", "[::]", "[::ffff:127.0.0.1]", "[::ffff:169.254.169.254]", "[::127.0.0.1]", "[::ffff:0:10.0.0.1]", "[64:ff9b::10.0.0.1]", "[64:ff9b:1::1]", "[2002:7f00:1::]", "[fd00::1]", "[fe80::1]", "[fec0::1]", "[ff02::1]", "[2001:db8::1]"];
    // new URL() rewrites [::ffff:127.0.0.1] as [::ffff:7f00:1], which used to get through.
    for (const host of hosts) expect(isPrivateIp(new URL(`http://${host}/`).hostname), host).toBe(true);
    expect(isPrivateIp("1:2:3")).toBe(true);
  });

  it("aren't confused with public ones", () => {
    for (const ip of ["93.184.216.34", "192.0.78.24", "2606:4700::6810:84e5", "2a00:1450:4009:80b::200e", "::ffff:8.8.8.8", "64:ff9b::8.8.8.8", "2001:4860:4860::8888"]) expect(isPrivateIp(ip), ip).toBe(false);
  });

  it("are refused after a redirect, for pages and for site icons", async () => {
    const { fetchFn, opened } = web({ "https://a.example/": redirect("http://[::ffff:7f00:1]/"), "https://a.example/favicon.ico": redirect("http://inside.example/admin") });
    await expect(fetchPage(fetchFn, "https://a.example/")).rejects.toThrow("private network");
    await expect(faviconSignal(fetchFn, null, "https://a.example/", "a.example", { x: "sbi" })).rejects.toThrow("private network");
    expect(opened).toEqual(["https://a.example/", "https://a.example/favicon.ico"]);
  });

  it("can't be reached through other kinds of address", async () => {
    const { fetchFn, opened } = web({ "https://a.example/": redirect("file://a.example/etc/passwd") });
    await expect(fetchPublic(fetchFn, "https://a.example/")).rejects.toThrow("isn't a web page");
    expect(opened).toHaveLength(1);
  });
});

describe("a site that tries to hold up the check", () => {
  it("is cut off after a size and a time", async () => {
    const endless = new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1000)) }));
    expect(await readCapped(endless, 2500)).toHaveLength(2500);
    const stalled = new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(10)) }));
    expect(await readCapped(stalled, 2500, 50)).toHaveLength(10);
  });
});

describe("text written to keep the server busy", () => {
  const off = async () => Promise.reject(new Error("offline"));
  // A long text of dots used to take minutes. The limit is generous, for slow test machines.
  it.each(["a.", "a@a.", "www.", "http://", "1 ", "<a href=", "upi://pay?pa=%"])("%s, over and over", async (unit) => {
    const text = unit.repeat(20000 / unit.length);
    const started = performance.now();
    await runMessageCheck(text, {}, { fetch: off });
    await runEmailCheck(text, {}, { fetch: off });
    expect(performance.now() - started).toBeLessThan(4000);
  });

  it("in a page's code", () => {
    const started = performance.now();
    for (const unit of ["<link ", "<meta http-equiv=refresh ", "<form action=", "<input ", "<iframe ", "<title>"]) {
      const html = unit.repeat(400_000 / unit.length);
      faviconUrl(html, "https://a.example/");
      contentSignals({ hops: [], finalUrl: "https://a.example/", status: 200, contentType: "text/html", html, headers: {} });
    }
    expect(performance.now() - started).toBeLessThan(8000);
  });

  it("still loses its links and keeps its words", () => {
    expect(exampleWords("Pay at https://sbi.co/x now, or sbi-kyc.top/pay today. See:http://a.b end. a.b c/d")).toBe("pay at now or today see end a b c d");
  });

  it("with a broken payment link doesn't stop the check", () => {
    expect(extractUpiIds("upi://pay?pa=%E0%A4%A and upi://pay?pa=shop%40okaxis")).toEqual(["shop@okaxis"]);
  });
});

describe("one person can't pass for many", () => {
  it("counts a whole IPv6 block as one caller", () => {
    expect(callerNetwork("2405:201:a:b:1:2:3:4")).toBe(callerNetwork("2405:201:a:b:ffff::1"));
    expect(callerNetwork("2405:201:a:b::1")).not.toBe(callerNetwork("2405:201:a:c::1"));
    expect(callerNetwork("::ffff:49.36.1.2")).toBe("49.36.1.2");
    expect(callerNetwork("49.36.1.2")).toBe("49.36.1.2");
    expect(callerNetwork("unknown")).toBe("unknown");
  });
});

it("secrets are compared in full, and a missing one never matches", async () => {
  expect(await sameSecret("abc", "abc")).toBe(true);
  for (const [given, secret] of [["abd", "abc"], ["ab", "abc"], [null, "abc"], ["", ""], ["abc", undefined]] as const) expect(await sameSecret(given, secret)).toBe(false);
});

describe("what the site and its jobs may run", () => {
  it("only our own scripts, besides Cloudflare's visit counter", () => {
    const policy = readFileSync("public/_headers", "utf8").match(/Content-Security-Policy: (.*)/)![1];
    const rule = (name: string) => policy.split("; ").find((r) => r.startsWith(name));
    expect(rule("script-src")).toBe("script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com");
    expect(rule("worker-src")).toBe("worker-src 'self'");
  });

  it("only actions pinned to one exact version, with stated permissions and no pasted-in inputs", () => {
    for (const file of readdirSync(".github/workflows")) {
      const text = readFileSync(`.github/workflows/${file}`, "utf8");
      for (const [, version] of text.matchAll(/uses: \S+@(\S+)/g)) expect(version, file).toMatch(/^[0-9a-f]{40}$/);
      expect(text, file).toMatch(/^permissions:/m);
      // Typed-in values go through env, so a command can't be hidden in one.
      for (const line of text.split("\n").filter((l) => /\$\{\{\s*inputs\./.test(l))) expect(line, file).toMatch(/^\s+(if|[A-Z_]+): \$\{\{/);
    }
  });
});
