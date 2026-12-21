import { useState } from "react";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SITE_URL } from "@/lib/scan/client";

const API = (import.meta.env.VITE_SUPABASE_URL ?? "https://YOUR-PROJECT.supabase.co").replace(/\/$/, "") + "/functions/v1";
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "PUBLIC_KEY";

const ENDPOINTS = [
  { path: "scan-url", body: '{"url":"example.com"}', what: "Website check. Returns verdict, riskScore, summary and every signal.", limit: "20 a minute" },
  { path: "check-message", body: '{"kind":"auto","text":"Your KYC is pending, call 98xxxxxx"}', what: 'Message, email ("kind":"email"), phone number or UPI ID ("kind":"identifier"). "auto" works it out.', limit: "15 a minute" },
  { path: "check-news", body: '{"url":"https://…"}', what: "News check, by link or with {\"text\": …}.", limit: "10 a minute" },
  { path: "check-reviews", body: '{"text":"★★★★★ Great product…"}', what: "Review check for a batch of reviews.", limit: "10 a minute" },
];

const Code = ({ children }: { children: string }) => <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs text-foreground">{children}</pre>;

export default function Developers() {
  const [domain, setDomain] = useState("yourshop.in");
  const badge = `<a href="${SITE_URL}/check?url=${encodeURIComponent(domain)}" target="_blank" rel="noopener">\n  <img src="${SITE_URL}/badge.svg" alt="Verify this site with Trustek Shield" width="190" height="40">\n</a>`;
  return (
    <PageShell title="API and badge" wide>
      <Prose>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Free API and badge</h1>
        <p>
          The same checks the site uses are available as a free JSON API, for apps, bots, newsrooms and researchers. No sign-up: send the public key below with each
          request. Each tool also has a site-wide daily cap, so please cache results and don't send the same address again and again.
        </p>
        <h2>Calling the API</h2>
      </Prose>
      <div className="mt-4 space-y-6">
        {ENDPOINTS.map((e) => (
          <div key={e.path} className="space-y-2">
            <p className="text-sm">
              <code className="font-semibold">POST /{e.path}</code> · {e.what} · Limit {e.limit} per address.
            </p>
            <Code>{`curl -X POST ${API}/${e.path} \\\n  -H "apikey: ${KEY}" -H "content-type: application/json" \\\n  -d '${e.body}'`}</Code>
          </div>
        ))}
      </div>
      <Prose>
        <p>
          Errors come back as <code>{'{"error": "…"}'}</code> with HTTP 400 (bad input), 413 (too large), 429 (slow down) or 500. Results include a <code>signature</code>;
          you can turn any result into a public link with <code>POST /site</code> and <code>{'{"action":"share","tool":"website","report":…}'}</code>.
        </p>
        <h3>Rules</h3>
        <ul>
          <li>Show users that results come from Trustek Shield, and link to the full report or to {SITE_URL}.</li>
          <li>Don't present a result as a guarantee, and don't resell raw API access.</li>
          <li>We may change limits to keep the service free. Big users: please get in touch first.</li>
        </ul>

        <h2>"Verify with Trustek" badge</h2>
        <p>
          Put this badge on your website so customers can check you in one click. It doesn't claim your site is safe; it opens a fresh, independent Website check of
          your domain. If your site ever gets flagged, the check will say so, which is exactly why customers can trust the badge.
        </p>
      </Prose>
      <div className="mt-4 space-y-3">
        <Label htmlFor="badge-domain">Your domain</Label>
        <Input id="badge-domain" value={domain} onChange={(e) => setDomain(e.target.value.trim())} className="max-w-sm" />
        <img src="/badge.svg" alt="Verify this site with Trustek Shield" width={190} height={40} />
        <Code>{badge}</Code>
      </div>
    </PageShell>
  );
}
