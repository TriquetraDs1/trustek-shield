import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// Set VITE_FEEDBACK_ENDPOINT (for example a Formspree form URL) to receive messages. Without it there is nowhere to send them, so no form is shown.
const FEEDBACK_ENDPOINT = import.meta.env.VITE_FEEDBACK_ENDPOINT;

export function FeedbackForm() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  if (!FEEDBACK_ENDPOINT) return null;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setState("sending");
    try {
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data),
      });
      setState(response.ok ? "sent" : "failed");
    } catch {
      setState("failed");
    }
  };

  return (
    <section id="feedback" className="container px-4 pt-14 sm:px-6">
      <h2 className="text-3xl font-bold">Write to us</h2>
      {state === "sent" ? (
        <p className="mt-3" role="status">Thanks, your message has been sent.</p>
      ) : (
        <form onSubmit={submit} className="mt-4 max-w-xl space-y-4">
          <p>Seen a scam we missed, or got something wrong? Tell us.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" autoComplete="name" required />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
          </div>
          <div>
            <Label htmlFor="message">Message</Label>
            <Textarea id="message" name="message" rows={5} required />
          </div>
          <Button type="submit" disabled={state === "sending"}>
            {state === "sending" ? "Sending…" : "Send"}
          </Button>
          {state === "failed" && <p className="text-destructive" role="alert">That didn't send. Please try again.</p>}
        </form>
      )}
    </section>
  );
}
