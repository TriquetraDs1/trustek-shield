import { Label } from "@/components/ui/label";
import { IMAGE_LANGUAGES, type ImageLanguage } from "@/lib/scan/ocr";
import { useReportText } from "@/lib/report/use-report-text";

/** The reader has to be told which script to look for: read as English, a Tamil message comes out as nonsense. */
export function ImageLanguagePicker({ id, value, onChange, disabled }: { id: string; value: ImageLanguage; onChange: (value: ImageLanguage) => void; disabled?: boolean }) {
  const tr = useReportText();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor={id}>{tr("Language in the picture")}</Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as ImageLanguage)}
        className="h-11 rounded border border-input bg-background px-3 text-base disabled:opacity-50"
      >
        {IMAGE_LANGUAGES.map(([code, label]) => (
          <option key={code} value={code}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
