import { Link } from "react-router-dom";
import { PageShell, Prose } from "@/components/layout/PageShell";

export default function Terms() {
  return (
    <PageShell title="Terms of use">
      <Prose>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Terms of use</h1>
        <p>Last updated 21 December 2026. By using Trustek Shield you agree to these terms.</p>
        <h2>What the service is</h2>
        <p>
          Trustek Shield gives automated, explained checks of links, messages, news and reviews. Results show warning signs; they are opinions based on the evidence
          listed, not statements of fact about any person or business, and not legal, financial or security advice.
        </p>
        <h2>No guarantee</h2>
        <p>
          The service is provided "as is". Automated checks can be wrong in both directions. "No red flags found" never means a site, message or person is safe. You are
          responsible for your own decisions, payments and the details you share. To the extent the law allows, we are not liable for losses from relying on a result.
        </p>
        <h2>Fair use</h2>
        <ul>
          <li>Don't use the service to break the law, harass anyone, or test which scams get past it in order to run them.</li>
          <li>Don't overload it. Automated use is welcome within the limits on the <Link to="/developers">API page</Link>.</li>
          <li>Don't submit reports you know are false. Abusive reporting is ignored.</li>
        </ul>
        <h2>Site owners</h2>
        <p>
          If your site has been flagged and you believe it's wrong, use the <Link to="/appeal">appeal form</Link>. We review appeals and correct mistakes.
        </p>
        <h2>Changes and law</h2>
        <p>We may update these terms and will change the date above when we do. These terms are governed by the laws of India.</p>
      </Prose>
    </PageShell>
  );
}
