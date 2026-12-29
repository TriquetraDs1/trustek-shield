import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { reportNumber } from "@/lib/scan/client";
import { SCAM_TYPES } from "../../../supabase/functions/_shared/message/scamtypes.ts";
import { useReportText } from "@/lib/report/use-report-text";

/** Report a scam phone number or UPI ID. Only a one-way hash of it is stored. */
export function ReportNumberForm({ defaultValue = "", heading = true }: { defaultValue?: string; heading?: boolean }) {
  const tr = useReportText();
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

  if (state === "sent") return <p role="status">{tr("Thanks. Your report helps warn the next person who checks this number. For money lost, also call 1930.")}</p>;
  return (
    <form onSubmit={submit} className="space-y-4 print:hidden">
      {heading && <h2 className="text-xl font-bold">{tr("Report a scam number or UPI ID")}</h2>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="rn-value">{tr("Number or UPI ID")}</Label>
          <Input id="rn-value" value={value} onChange={(e) => setValue(e.target.value)} placeholder={defaultValue || "+91… or name@upi"} required={!defaultValue} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="rn-type">{tr("What kind of scam?")}</Label>
          <select id="rn-type" value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 w-full rounded border border-input bg-background px-3">
            <option value="">{tr("Not sure / other")}</option>
            {SCAM_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {tr(t.label)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rn-note">{tr("What happened? (optional, don't include personal details)")}</Label>
        <Textarea id="rn-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button type="submit" variant="outline" disabled={state === "sending"}>
        {state === "sending" ? tr("Sending…") : tr("Send report")}
      </Button>
      {error && <p className="text-sm text-destructive" role="alert">{tr(error)}</p>}
      <p className="text-sm text-muted-foreground">{tr("We store only a scrambled form of the number, so the list can't be read back. Reports aren't checked one by one; the count is shown as a warning, never as proof.")}</p>
    </form>
  );
}
