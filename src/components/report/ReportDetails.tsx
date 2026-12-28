import type { Clue } from "@/lib/report/clues";
import type { Fact, Place, ScorePart } from "@/lib/report/details";
import type { PageView } from "../../../supabase/functions/_shared/scan/types.ts";
import { StatusWord } from "./StatusWord";

export function FactsTable({ facts }: { facts: Fact[] }) {
  return (
    <dl className="divide-y divide-border border-y border-border">
      {facts.map((f, i) => (
        <div key={`${f.label}-${i}`} className="gap-4 py-2 sm:grid sm:grid-cols-[14rem_1fr]">
          <dt className="text-muted-foreground [overflow-wrap:anywhere]">{f.label}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            {f.value}
            {f.url && (
              <>
                {" "}
                <a href={f.url} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-4 hover:no-underline">
                  Read it<span className="sr-only"> at {f.label}</span>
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
  return (
    <div className="[overflow-wrap:anywhere]">
      <blockquote className="border-l-4 border-border pl-4">
        {page.title && <p className="font-semibold">{page.title}</p>}
        {page.excerpt && <p>{page.excerpt}</p>}
      </blockquote>
      <p className="mt-2 text-sm text-muted-foreground">
        Copied from the page as {page.seenAs === "phone" ? "a phone" : "a computer"} sees it. These are the site's words, not ours.
        {page.asksFor.length > 0 && ` It asks for ${page.asksFor.join(" and ")}.`}
      </p>
    </div>
  );
}

export function ScoreTable({ parts, total }: { parts: ScorePart[]; total: number }) {
  return (
    <>
      <table className="w-full text-left">
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th className="py-2 pr-4 font-normal">Finding</th>
            <th className="py-2 pr-4 font-normal">Result</th>
            <th className="py-2 text-right font-normal">Risk on its own</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {parts.map((p, i) => (
            <tr key={`${p.label}-${i}`}>
              <td className="py-2 pr-4">{p.label}</td>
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
              Combined
            </td>
            <td className="py-2 text-right tabular-nums">{total}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-1 text-sm text-muted-foreground">The findings are combined, not added up, so a pile of small signs can't outweigh one serious one. A match on a threat list sets the score to at least 95.</p>
    </>
  );
}

export function Places({ items }: { items: Place[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((p) => (
        <li key={p.label} className="gap-4 py-2 sm:grid sm:grid-cols-[14rem_1fr]">
          <a href={p.url} {...(p.url.startsWith("mailto:") ? {} : { target: "_blank", rel: "noreferrer noopener" })} className="text-primary underline underline-offset-4 [overflow-wrap:anywhere] hover:no-underline">
            {p.label}
          </a>
          <p className="min-w-0 [overflow-wrap:anywhere]">{p.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function Clues({ items }: { items: Clue[] }) {
  return (
    <>
      <ul className="divide-y divide-border border-y border-border">
        {items.map((c) => (
          <li key={c.why} className="gap-4 py-2 sm:grid sm:grid-cols-[14rem_1fr]">
            <q className="font-semibold [overflow-wrap:anywhere]">{c.quote}</q>
            <p>{c.why}</p>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted-foreground">An honest message can use any one of these. Several together is how scams work. Only you see these quotes: they aren't saved or shared.</p>
    </>
  );
}
