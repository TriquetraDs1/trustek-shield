import { Link } from "react-router-dom";
import { PageShell, Prose } from "@/components/layout/PageShell";

const SOURCES: Array<{ name: string; url: string; used: string; licence: string }> = [
  { name: "Google Safe Browsing", url: "https://safebrowsing.google.com", used: "Suspected phishing and malware addresses (Website, Message and Review check, browser extension)", licence: "Free, non-commercial use only" },
  { name: "Phishing.Database", url: "https://github.com/Phishing-Database/Phishing.Database", used: "Reported phishing addresses (Website check, training)", licence: "MIT" },
  { name: "OpenPhish community feed", url: "https://openphish.com/phishing_feeds.html", used: "Newly reported phishing addresses (Website check, accuracy tests; never model training)", licence: "Free community feed, limited commercial use" },
  { name: "Phishing & Malware Website Snapshots", url: "https://huggingface.co/datasets/nyuuzyou/phishing-snapshots", used: "Saved scam pages that teach Website check how scams are worded (training)", licence: "CC0 1.0" },
  { name: "Phishing Dataset (ealvaradob)", url: "https://huggingface.co/datasets/ealvaradob/phishing-dataset", used: "Saved real pages for the same training; its scam pages are only used for testing", licence: "Apache 2.0" },
  { name: "The Block List Project", url: "https://github.com/blocklistproject/Lists", used: "Listed phishing, scam, fraud and betting addresses, refreshed daily (Website check)", licence: "Unlicense (public domain)" },
  { name: "Chrome UX Report (top sites in India)", url: "https://github.com/zakird/crux-top-lists", used: "Which Indian sites the round-the-clock scan opens, and which have been in use for over a year", licence: "CC BY-SA 4.0" },
  { name: "WhoisDS newly registered domains", url: "https://github.com/cenk/nrd", used: "Finding new names that copy a known brand, for the round-the-clock scan", licence: "Free to reuse, per WhoisDS" },
  { name: "RDAP domain registries", url: "https://about.rdap.org", used: "When a domain was registered, and finding new .in names that copy a known brand", licence: "Public registration data" },
  { name: "Google Public DNS", url: "https://developers.google.com/speed/public-dns", used: "Whether a domain resolves and its mail setup", licence: "Free public service" },
  { name: "crt.sh and Cert Spotter (SSLMate)", url: "https://crt.sh", used: "Certificate history", licence: "Public Certificate Transparency logs" },
  { name: "Team Cymru IP to ASN", url: "https://team-cymru.com/ip-asn-mapping", used: "Which company's network a site runs on, asked through Google Public DNS (Website and Message check)", licence: "Free public service" },
  { name: "Tranco list", url: "https://tranco-list.eu", used: "Whether a site is among the 100,000 most visited", licence: "Free for research and commercial use; Le Pochat et al., NDSS 2019" },
  { name: "GDELT Project", url: "https://www.gdeltproject.org", used: "Whether other outlets report the same story (News check)", licence: "Free and open, with citation" },
  { name: "Google Fact Check Tools", url: "https://toolbox.google.com/factcheck/explorer", used: "Published fact-checks of a claim", licence: "ClaimReview data published by fact-checkers" },
  { name: "Data Commons ClaimReview feed", url: "https://datacommons.org/factcheck/", used: "Archive of past fact-checks, matched by meaning", licence: "CC BY 4.0" },
  { name: "gte-small embeddings", url: "https://huggingface.co/Supabase/gte-small", used: "Matching reworded claims to fact-checks", licence: "MIT" },
  { name: "Tesseract.js and jsQR", url: "https://tesseract.projectnaptha.com", used: "Reading text and QR codes in screenshots, on your device", licence: "Apache 2.0" },
  { name: "Google Gemini (optional)", url: "https://ai.google.dev", used: "Reading screenshots sent to the bots, picking claims and a plain-words summary in News check, review summaries", licence: "Google API terms. Marked as AI wherever used" },
  { name: "Cloudflare Browser Rendering", url: "https://developers.cloudflare.com/browser-rendering/", used: "The picture of a page you can ask for in a report, and comparing pages with real login pages", licence: "Cloudflare terms" },
  { name: "Trustek community reports", url: "/alerts", used: "Sites, numbers and UPI IDs reported by users. Shown as unreviewed until checked", licence: "Our own data" },
];

export default function HowWeCheck() {
  return (
    <PageShell title="How we check" wide>
      <Prose>
        <h1>How we check</h1>
        <p>
          Each check looks at many separate signals, shows every one of them, and links to where the evidence came from. No single signal decides the result, except
          being on a reviewed list of known dangerous sites.
        </p>
        <h2>What we read</h2>
        <ul>
          <li>
            <strong>Website check</strong> opens the link as a computer and as a phone, then up to 8 more pages of the same site, such as its contact, sign-in, payment and
            policy pages, and the site's own scripts. It never fills in a form or opens links that could change something, like "log out" or "confirm".
          </li>
          <li>
            <strong>News check</strong> reads the story, looks up as many as six of its claims, and opens up to four other outlets' articles and two fact-checks to compare
            numbers, statements and quotes. What differs is shown to you, but only fact-checks, the publisher and how many outlets really carry the story decide the result.
          </li>
          <li>
            <strong>See the page without opening it</strong> opens the link in a browser at Cloudflare, the way a phone would, and shows you a picture of the first screen. We
            don't keep the picture.
          </li>
          <li>Links inside a message get the page checks, without the rest of the site.</li>
        </ul>
        <h2>How the verdict is worked out</h2>
        <ul>
          <li>
            <strong>Likely dangerous:</strong> on a known-threat list, or several strong signs together (like a new lookalike domain asking for passwords).
          </li>
          <li>
            <strong>Suspicious:</strong> at least one serious sign, or several smaller ones.
          </li>
          <li>
            <strong>No red flags found:</strong> nothing worrying in the checks that ran. This is not a guarantee: a brand-new scam can pass every test.
          </li>
          <li>
            <strong>Couldn't fully check:</strong> too many outside sources failed to answer to say anything useful.
          </li>
        </ul>
        <p>
          The weights come from testing against fresh phishing links and real sites every night. See the <Link to="/accuracy">accuracy page</Link>. Reports from
          users never block anything on their own: they appear as a warning until someone reviews them, and site owners can <Link to="/appeal">appeal</Link>.
        </p>
        <h2>The round-the-clock scan</h2>
        <p>
          Every few hours a program opens about 3,000 pages: listed scam addresses, new names that copy a brand, and Indian sites, each looked at again after a few days
          or weeks. The home page shows the totals. A site counts as trustworthy only if its owner is checked (government, banks, colleges and known brands) or it has
          been widely used in India for over a year and came back clean twice, at least a week apart. One warning sign and it drops out. This never changes a result:
          when you check a link, it's scanned from scratch.
        </p>
        <h2>About Google's threat lists</h2>
        <p>
          Google works to provide the most accurate and up-to-date information about unsafe web resources. However, Google cannot guarantee that its information is
          comprehensive and error-free: some risky sites may not be identified, and some safe sites may be identified in error. Warnings based on these lists say
          "Advisory provided by Google".
        </p>
        <h2>Every source we use</h2>
      </Prose>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="py-2 pr-4 font-semibold">Source</th>
              <th className="py-2 pr-4 font-semibold">What we use it for</th>
              <th className="py-2 font-semibold">Licence or terms</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {SOURCES.map((s) => (
              <tr key={s.name}>
                <td className="py-2 pr-4 align-top">
                  {s.url.startsWith("/") ? <Link className="text-primary underline" to={s.url}>{s.name}</Link> : <a className="text-primary underline" href={s.url} target="_blank" rel="noreferrer noopener">{s.name}</a>}
                </td>
                <td className="py-2 pr-4 align-top text-muted-foreground">{s.used}</td>
                <td className="py-2 align-top text-muted-foreground">{s.licence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Prose>
        <h2>What we don't do</h2>
        <ul>
          <li>We never open a site on your device to check it; our servers fetch it, with protections against being tricked into internal networks.</li>
          <li>We don't store the messages, emails or reviews you check. Only the type of scam found is counted, for the alerts page.</li>
          <li>Where AI is used it is labelled, it only summarises evidence we collected, and it never decides the verdict.</li>
        </ul>
      </Prose>
    </PageShell>
  );
}
