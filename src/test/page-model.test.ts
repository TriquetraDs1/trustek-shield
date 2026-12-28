// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pageScore, pageWords, pageWordingSignal } from "../../supabase/functions/_shared/scan/page-model.ts";
import { wordingSignal } from "../../supabase/functions/_shared/scan/checks/page.ts";
import { runScan } from "../../supabase/functions/_shared/scan/index.ts";

const NOW = new Date("2026-12-23T00:00:00Z");
const SCAM = ["SBI KYC Update", "SBI KYC Update Your account will be blocked today. Verify your PAN and mobile number to continue net banking login. Enter your user ID, password and OTP to keep your account active"] as const;

describe("page wording model", () => {
  it("reads words the same way as the training code", () => {
    expect(pageWords("Verify  your ACCOUNT, 2026!", 10)).toEqual(["verify", "your", "account", "0"]);
    // Lookalike letters used to dodge filters.
    expect(pageWords("𝗠𝗲𝘁å𝗺å𝘀𝗸 Login", 10)).toEqual(["metamask", "login"]);
    expect(pageWords("a b c d", 2)).toEqual(["a", "b"]);
  });

  it("recognises scam wording", () => {
    expect(pageWordingSignal(...SCAM)?.id).toBe("page-wording");
  });

  it("stays quiet on ordinary small sites and pages with little text", () => {
    const real = [
      ["Sharma Sweets", "Sharma Sweets Home Menu Contact Order fresh mithai, namkeen and gift boxes in Jaipur. Call us or visit our shop on MI Road."],
      ["Login - School Portal", "Login - School Portal Username Password Remember me Forgot password? Sign in Copyright 2026 St Mary School"],
      ["My portfolio", "My portfolio Hi, I am a web developer from Bengaluru. Projects Skills Contact GitHub LinkedIn"],
      ["Student login | ERP", "Student login | ERP Enter registration number Enter password Captcha Login New user? Register here"],
    ];
    for (const [title, text] of real) expect(pageWordingSignal(title, text), title).toBeNull();
    expect(pageScore("Verify", "Verify your account")).toBeNull();
  });

  it("doesn't take other languages, or a web server's own page, for a scam", () => {
    // Made up, in the style of the real pages the older model flagged.
    const real = [
      ["Universidad del Valle", "Universidad del Valle Saltar al contenido principal Inicio Conócenos Oferta educativa Admisiones Noticias Biblioteca Contacto Bienvenidos a la plataforma virtual para estudiantes y docentes. Consulta el calendario escolar y los horarios de atención."],
      ["Lavka: аквариумы", "Lavka: аквариумы Магазин аквариумов в Санкт-Петербурге: рыбки, растения, корм и оборудование. Доставка по городу. Каталог Новости Контакты О нас Режим работы ежедневно с десяти до восьми"],
      ["Theater am Markt", "Theater am Markt Zum Inhalt springen Spielplan Karten Abonnement Über uns Kontakt Impressum Datenschutz Unser Spielplan für Januar ist da. Karten gibt es an der Theaterkasse und online."],
    ];
    for (const [title, text] of real) expect(pageWordingSignal(title, text), title).toBeNull();
    const page = (html: string) => ({ hops: [], finalUrl: "https://a.example/", status: 200, contentType: "text/html", html, headers: {} });
    expect(wordingSignal(page(`<title>Welcome to nginx!</title><p>${SCAM[1]}</p>`))).toBeNull();
    expect(wordingSignal(page(`<title>${SCAM[0]}</title><p>${SCAM[1]}</p>`))?.id).toBe("page-wording");
  });

  const scan = (url: string, registered: string) =>
    runScan(url, {}, {
      now: () => NOW,
      model: null,
      fetch: async (u) => {
        if (u.includes("rdap")) return Response.json({ events: [{ eventAction: "registration", eventDate: registered }] });
        if (u.startsWith("https://dns.google")) return Response.json({ Status: 0, Answer: [{ name: "x", type: 1, data: "203.0.113.9" }] });
        // The visible text of a page includes its title, so this reads as exactly SCAM[1].
        return new Response(`<title>${SCAM[0]}</title><p>${SCAM[1].slice(SCAM[0].length)}</p>`, { headers: { "content-type": "text/html" } });
      },
    });
  const wording = async (url: string, registered: string) => (await scan(url, registered)).signals.find((s) => s.id === "page-wording")?.weight ?? 0;

  it("counts for little on a domain that has existed for years, and never against a brand's own site", async () => {
    expect(await wording("https://plain-name-here.com", "2026-11-01T00:00:00Z")).toBeGreaterThan(5);
    expect(await wording("https://plain-name-here.com", "2012-01-01T00:00:00Z")).toBe(5);
    expect(await wording("https://onlinesbi.sbi", "2026-11-01T00:00:00Z")).toBe(0);
  });
});
