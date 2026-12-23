import { Link } from "react-router-dom";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { COMPANY } from "@/lib/company";

export default function About() {
  return (
    <PageShell title="About">
      <Prose>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">About Trustek Shield</h1>
        <p>
          Trustek Shield helps people in India check links, messages, news and reviews before they trust them. Every check explains what it found and where the
          evidence came from, so you can decide for yourself instead of trusting a black box.
        </p>
        <p>
          The checks are free. We don't run ads, sell data or ask for anything to use the basic checks. Read <Link to="/how-we-check">how we check</Link>, see our{" "}
          <Link to="/accuracy">measured accuracy</Link>, and our <Link to="/privacy">privacy policy</Link>.
        </p>

        <h2>Who runs it</h2>
        <ul>
          <li>
            <strong>Name:</strong> {COMPANY.name}
          </li>
          {COMPANY.owner && (
            <li>
              <strong>Founder:</strong> {COMPANY.owner}
            </li>
          )}
          {COMPANY.address && (
            <li>
              <strong>Address:</strong> {COMPANY.address}
            </li>
          )}
          {COMPANY.udyam && (
            <li>
              <strong>Udyam (MSME) registration:</strong> {COMPANY.udyam}
            </li>
          )}
          {COMPANY.dpiit && (
            <li>
              <strong>Startup India (DPIIT) recognition:</strong> {COMPANY.dpiit}
            </li>
          )}
          {COMPANY.email && (
            <li>
              <strong>Contact:</strong> <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
            </li>
          )}
        </ul>

        <h2>Grievance officer</h2>
        <p>
          Under India's IT Rules, 2021 and the Digital Personal Data Protection Act, 2023, you can raise a complaint about content or about your personal data with our
          grievance officer{COMPANY.grievanceOfficer ? `, ${COMPANY.grievanceOfficer}` : ""}
          {COMPANY.grievanceEmail ? (
            <>
              , at <a href={`mailto:${COMPANY.grievanceEmail}`}>{COMPANY.grievanceEmail}</a>
            </>
          ) : (
            <> , using the contact form on the home page</>
          )}
          . We acknowledge complaints within 24 hours and resolve them within 15 days.
        </p>

        <h2>Get help with a scam</h2>
        <p>
          Trustek can't recover money. If you've lost money, call the National Cyber Crime Helpline <strong>1930</strong> immediately, or report at{" "}
          <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer noopener">cybercrime.gov.in</a>.
        </p>
      </Prose>
    </PageShell>
  );
}
