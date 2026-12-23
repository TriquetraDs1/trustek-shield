import { FormEvent, useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { reportNumber } from "@/lib/scan/client";
import { SCAM_TYPES } from "../../../supabase/functions/_shared/message/scamtypes.ts";

/** Report a scam phone number or UPI ID. Only a one-way hash of it is stored. */
export function ReportNumberForm({ defaultValue = "" }: { defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState("sending");
    setError(null);
    try {
      await reportNumber({ value: value || defaultValue, category: category || undefined, note: note || undefined });
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the report.");
      setState("idle");
    }
  };

  if (state === "sent") return <p className="rounded-md border border-border p-4 text-sm">Thanks. Your report helps warn the next person who checks this number. For money lost, also call 1930.</p>;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-border p-4 print:hidden">
      <p className="flex items-center gap-2 font-medium">
        <Flag className="h-4 w-4 text-highlight" /> Report a scam number or UPI ID
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="rn-value">Number or UPI ID</Label>
          <Input id="rn-value" value={value} onChange={(e) => setValue(e.target.value)} placeholder={defaultValue || "+91… or name@upi"} required={!defaultValue} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="rn-type">What kind of scam?</Label>
          <select id="rn-type" value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value="">Not sure / other</option>
            {SCAM_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rn-note">What happened? (optional, don't include personal details)</Label>
        <Textarea id="rn-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button type="submit" variant="outline" disabled={state === "sending"}>
        {state === "sending" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Send report
      </Button>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <p className="text-xs text-muted-foreground">We store only a scrambled form of the number, so the list can't be read back. Reports aren't checked one by one; the count is shown as a warning, never as proof.</p>
    </form>
  );
}
