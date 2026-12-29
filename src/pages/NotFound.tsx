import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";

export default function NotFound() {
  return (
    <PageShell title="Page not found" heading="We can't find that page">
      <p className="text-lg">The address may be mistyped, or the page may have moved.</p>
      <p className="mt-3 text-lg">
        <Link to="/" className="text-primary underline">
          Go to the home page
        </Link>
      </p>
    </PageShell>
  );
}
