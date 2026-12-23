import { Link } from "react-router-dom";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { COMPANY } from "@/lib/company";

export default function Security() {
  return (
    <PageShell title="Security">
      <Prose>
        <h1>Security</h1>
        <h2>Report a vulnerability</h2>
        <p>
          Found a security problem? Please tell us privately
          {COMPANY.email ? (
            <>
              {" "}
              at <a href={`mailto:${COMPANY.email}?subject=Security%20report`}>{COMPANY.email}</a>
            </>
          ) : (
            <>
              {" "}
              through the <Link to="/appeal">appeal form</Link>
            </>
          )}{" "}
          with steps to reproduce it. We'll reply within 3 working days, keep you updated, and credit you here if you'd like. Please don't access other people's data,
          disrupt the service or publish the problem before it's fixed. Good-faith research under these rules is welcome and we won't take action against it.
        </p>
        <h2>How we protect the service</h2>
        <ul>
          <li>HTTPS everywhere, with strict security headers (Content Security Policy, no framing, HSTS).</li>
          <li>The database is closed to the public; only our server functions can read or write it, and secret keys never reach the browser.</li>
          <li>Our servers refuse to fetch private or internal network addresses, so the checker can't be used to attack networks.</li>
          <li>Shared reports are signed when they're made, so a shared link can't be edited to show a fake result.</li>
          <li>Rate limits per person and daily caps per tool protect the service from abuse.</li>
          <li>Dependencies are checked automatically every week.</li>
        </ul>
      </Prose>
    </PageShell>
  );
}
