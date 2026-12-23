import { FormEvent, useState } from "react";
import { Loader2 } from "lucide-react";
import { PageShell, Prose } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { sendAppeal } from "@/lib/scan/client";

export default function Appeal() {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("sending");
    setError(null);
    try {
      await sendAppeal({ url: String(form.get("url")), contact: String(form.get("contact")), note: String(form.get("note") ?? "") });
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send.");
      setState("idle");
    }
  };
  return (
    <PageShell title="Appeal a result">
      <Prose>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Was your site flagged wrongly?</h1>
        <p>
          Automated checks make mistakes, and we'd rather fix them quickly. Tell us which site and why the result is wrong. A person reviews every appeal, usually
          within 3 working days. If your site was on our blocklist and the appeal is accepted, it's removed.
        </p>
      </Prose>
      {state === "sent" ? (
        <p className="mt-8 rounded-lg border border-border p-5">Thanks, we've got your appeal and will reply to the contact you gave.</p>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="ap-url">Your site's address</Label>
            <Input id="ap-url" name="url" placeholder="https://yourbusiness.in" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ap-contact">Email or phone for our reply</Label>
            <Input id="ap-contact" name="contact" required maxLength={200} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ap-note">What's wrong with the result?</Label>
            <Textarea id="ap-note" name="note" rows={5} maxLength={1000} placeholder="For example: we're a registered business since 2015, the domain is new because we moved from our old one…" />
          </div>
          <Button type="submit" disabled={state === "sending"}>
            {state === "sending" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Send appeal
          </Button>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </form>
      )}
    </PageShell>
  );
}
