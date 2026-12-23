import { Link } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";

export default function NotFound() {
  return (
    <PageShell title="Page not found">
      <h1>We can't find that page</h1>
      <p className="mt-3">The address may be mistyped, or the page may have moved.</p>
      <p className="mt-3">
        <Link to="/" className="text-primary underline">
          Go to the home page
        </Link>
      </p>
    </PageShell>
  );
}
