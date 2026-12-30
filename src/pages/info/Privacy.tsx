import { Link } from "react-router-dom";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { COMPANY, SITE_HOST } from "@/lib/company";

export default function Privacy() {
  const contact = COMPANY.grievanceEmail || COMPANY.email;
  return (
    <PageShell title="Privacy policy">
      <Prose>
        <h1>Privacy policy</h1>
        <p>Last updated 30 December 2026. This policy follows India's Digital Personal Data Protection Act, 2023 (DPDP Act).</p>

        <h2>The short version</h2>
        <ul>
          <li>We don't sell data, show ads or use tracking cookies.</li>
          <li>What you check is processed to give you a result and then thrown away, except in the cases listed below.</li>
          <li>Screenshots you upload on the website are read on your own device. The picture isn't uploaded; only the text found in it is sent for checking.</li>
        </ul>

        <h2>What we process and why</h2>
        <ul>
          <li>
            <strong>Things you check</strong> (links, messages, emails, news, reviews, phone numbers, UPI IDs) are sent to our servers to run the check. We don't keep the
            text. For messages we count only the type of scam found (for example "fake KYC"), with no text or link to you.
          </li>
          <li>
            <strong>Your IP address</strong> is turned into a one-way scrambled code to apply rate limits and to tell reports from different people apart. The address
            itself is never stored.
          </li>
          <li>
            <strong>Reports you send</strong> (scam sites, scam numbers and UPI IDs, "was this right?" answers) are stored to warn others and to improve the checks. Phone
            numbers and UPI IDs are stored only as scrambled codes.
          </li>
          <li>
            <strong>Shared reports</strong>: when you press share, a copy of that report is stored for 90 days so the link works, then deleted.
          </li>
          <li>
            <strong>Appeals</strong>: we keep the contact details you give us to reply, until you ask us to delete them. The same goes for businesses that signed up for lookalike alerts, which are switched off for now.
          </li>
          <li>
            <strong>Bots</strong>: messages and pictures you send to our Telegram or WhatsApp bot are checked like the website and not kept. A copy of the report, which can
            quote a link or a few words from the message, is stored for 90 days so its "Full report" link works. Telegram or Meta also process your messages under
            their own policies.
          </li>
          <li>
            <strong>On your device only</strong>: your check history, the last 20 reports, watched sites, language and theme are saved in your browser's storage. You can clear them from the
            dashboard.
          </li>
        </ul>

        <h2>Who else sees data</h2>
        <p>
          To run checks we send the minimum needed to these services: the address you check to Google (Safe Browsing), DNS, domain registries and certificate logs, and its server's IP address to Team Cymru (through DNS);
          if you press "See the page without opening it", the address also goes to a browser at Cloudflare that opens it and takes a picture, which we don't keep;
          keywords and claims to GDELT and Google Fact Check Tools; and, only when that optional feature is on, text or pictures to Google Gemini. Our hosting
          providers are Supabase (servers in Mumbai, India) and Cloudflare. The full list is on <Link to="/how-we-check">How we check</Link>. Reports also link to other sites where you can look further. Nothing goes to them unless you open one;
          then they get what the link says, such as a website's name or a few words of the message you pasted.
        </p>

        <h2>Your rights</h2>
        <p>
          You can ask to see, correct or delete personal data we hold about you, withdraw consent, and nominate someone to act for you.{" "}
          {contact ? (
            <>
              Write to {COMPANY.grievanceOfficer ? `our grievance officer (${COMPANY.grievanceOfficer})` : "us"} at <a href={`mailto:${contact}`}>{contact}</a>
            </>
          ) : (
            <>
              Send your request with the <Link to="/appeal">appeal form</Link>, entering {SITE_HOST} as the site
            </>
          )}
          . We reply within 30 days. If you're not satisfied, you can complain to the Data Protection Board of India.
        </p>

        <h2>Children</h2>
        <p>Trustek Shield is not meant for children under 18 to use on their own. We don't knowingly collect children's data.</p>

        <h2>Security</h2>
        <p>
          Data is encrypted in transit, our database is closed to the public, and secret keys never reach the browser. See our <Link to="/security">security page</Link>.
        </p>
      </Prose>
    </PageShell>
  );
}
