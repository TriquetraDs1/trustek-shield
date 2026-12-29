import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { registerBrand, verifyBrand } from "@/lib/scan/client";

export default function Business() {
  const [domain, setDomain] = useState("");
  const [contact, setContact] = useState("");
  const [record, setRecord] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const register = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await registerBrand(domain, contact);
      setDomain(result.domain);
      setRecord(result.record);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn't register.");
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await verifyBrand(domain);
      setVerified(result.verified);
      if (!result.verified) setMessage("We can't see the record yet. DNS changes can take up to an hour; try again later.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn't verify.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageShell title="For businesses">
      <Prose>
        <h1>Protect your brand from lookalike sites</h1>
        <p>
          Scammers copy shops, banks and service companies with lookalike domains like <code>yourshop-offer.in</code> or <code>yourrshop.com</code>. Register
          your domain and twice a day we'll try hundreds of misspellings and variations of your name, .in included, and email you when somebody registers one, so you can
          get it taken down early. We can't guess every name, so no alert doesn't mean no copies.
        </p>
        <p>
          It's free. You'll prove you own the domain by adding one DNS record. You can also add our <Link to="/developers">"Verify with Trustek" badge</Link> to your
          site.
        </p>
      </Prose>
      {verified ? (
        <p className="mt-8 border-l-4 border-ok pl-4">
          <strong>{domain}</strong> is verified and protected. Alerts will go to {contact || "the address you gave"}.
        </p>
      ) : !record ? (
        <form onSubmit={register} className="mt-8 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="b-domain">Your domain</Label>
            <Input id="b-domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourshop.in" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="b-contact">Email for alerts</Label>
            <Input id="b-contact" type="email" value={contact} onChange={(e) => setContact(e.target.value)} required />
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? "Please wait…" : "Continue"}
          </Button>
        </form>
      ) : (
        <div className="mt-8 space-y-4">
          <p>
            Add this <strong>TXT record</strong> to <strong>{domain}</strong> in your domain provider's DNS settings (GoDaddy, Hostinger, Cloudflare…). Leave the
            name/host as <code>@</code>.
          </p>
          <pre className="overflow-x-auto rounded bg-muted p-3 text-sm">{record}</pre>
          <Button onClick={() => void verify()} disabled={busy}>
            {busy ? "Looking for it…" : "I've added it, verify"}
          </Button>
        </div>
      )}
      {message && <p className="mt-4 text-sm text-muted-foreground" role="status">{message}</p>}
    </PageShell>
  );
}
