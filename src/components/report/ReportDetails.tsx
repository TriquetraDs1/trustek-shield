import type { Clue } from "@/lib/report/clues";
import type { Fact, Place, ScorePart } from "@/lib/report/details";
import type { PageView } from "../../../supabase/functions/_shared/scan/types.ts";
import { StatusWord } from "./StatusWord";
import { useReportText } from "@/lib/report/use-report-text";

export function FactsTable({ facts }: { facts: Fact[] }) {
  const tr = useReportText();
  return (
    <dl className="divide-y divide-border border-y border-border">
      {facts.map((f, i) => (
        <div key={`${f.label}-${i}`} className="gap-4 py-2 sm:grid sm:grid-cols-[14rem_1fr]">
          <dt className="text-muted-foreground [overflow-wrap:anywhere]">{tr(f.label)}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            {tr(f.value)}
            {f.url && (
              <>
                {" "}
                <a href={f.url} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-4 hover:no-underline">
                  {tr("Read it")}<span className="sr-only"> ({tr(f.label)})</span>
                </a>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The page's own words, so nobody has to open a risky link to see what it is. */
export function PageQuote({ page }: { page: PageView }) {
  const tr = useReportText();
  return (
    <div className="[overflow-wrap:anywhere]">
      <blockquote className="border-l-4 border-border pl-4">
        {page.title && <p className="font-semibold">{page.title}</p>}
        {page.excerpt && <p>{page.excerpt}</p>}
      </blockquote>
      <p className="mt-2 text-sm text-muted-foreground">
        {tr(`Copied from the page as ${page.seenAs === "phone" ? "a phone" : "a computer"} sees it. These are the site's words, not ours.`)}
        {page.asksFor.length > 0 && ` ${tr(`It asks for ${page.asksFor.join(" and ")}.`)}`}
      </p>
    </div>
  );
}

export function ScoreTable({ parts, total }: { parts: ScorePart[]; total: number }) {
  const tr = useReportText();
  return (
    <>
      <table className="w-full text-left">
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th className="py-2 pr-4 font-normal">{tr("Finding")}</th>
            <th className="py-2 pr-4 font-normal">{tr("Result")}</th>
            <th className="py-2 text-right font-normal">{tr("Risk on its own")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {parts.map((p, i) => (
            <tr key={`${p.label}-${i}`}>
              <td className="py-2 pr-4">{tr(p.label)}</td>
              <td className="py-2 pr-4">
                <StatusWord status={p.status} />
              </td>
              <td className="py-2 text-right tabular-nums">{p.weight}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-foreground font-semibold">
          <tr>
            <td className="py-2 pr-4" colSpan={2}>
              {tr("Combined")}
            </td>
            <td className="py-2 text-right tabular-nums">{total}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-1 text-sm text-muted-foreground">{tr("The findings are combined, not added up, so a pile of small signs can't outweigh one serious one. A match on a threat list sets the score to at least 95.")}</p>
    </>
  );
}

export function Places({ items }: { items: Place[] }) {
  const tr = useReportText();
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((p) => (
        <li key={p.label} className="gap-4 py-2 sm:grid sm:grid-cols-[14rem_1fr]">
          <a href={p.url} {...(p.url.startsWith("mailto:") ? {} : { target: "_blank", rel: "noreferrer noopener" })} className="text-primary underline underline-offset-4 [overflow-wrap:anywhere] hover:no-underline">
            {tr(p.label)}
          </a>
          <p className="min-w-0 [overflow-wrap:anywhere]">{tr(p.text)}</p>
        </li>
      ))}
    </ul>
  );
}

export function Clues({ items }: { items: Clue[] }) {
  const tr = useReportText();
  return (
    <>
      <ul className="divide-y divide-border border-y border-border">
        {items.map((c) => (
          <li key={c.why} className="gap-4 py-2 sm:grid sm:grid-cols-[14rem_1fr]">
            <q className="font-semibold [overflow-wrap:anywhere]">{c.quote}</q>
            <p>{tr(c.why)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted-foreground">{tr("An honest message can use any one of these. Several together is how scams work. Only you see these quotes: they aren't saved or shared.")}</p>
    </>
  );
}
