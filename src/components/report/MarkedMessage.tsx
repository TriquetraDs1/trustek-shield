import type { CSSProperties, ReactNode } from "react";
import type { Clue } from "@/lib/report/clues";
import { cn } from "@/lib/utils";

/** Words gone over with a marker pen, one after the other. `n` is the number of the note that explains them. */
export function Mark({ n, children, drawn = true }: { n: number; children: ReactNode; drawn?: boolean }) {
  return (
    <mark className={cn("pen", drawn && "pen-drawn")} style={{ "--pen": n - 1 } as CSSProperties}>
      {children}
      <sup className="ml-1 text-[0.65em] font-bold">{n}</sup>
    </mark>
  );
}

/** What the reader pasted, with the words that do the scammer's work marked. */
export function MarkedMessage({ text, clues }: { text: string; clues: Clue[] }) {
  const pieces: ReactNode[] = [];
  let at = 0;
  clues.forEach((clue, i) => {
    pieces.push(text.slice(at, clue.from), <Mark key={clue.from} n={i + 1}>{text.slice(clue.from, clue.to)}</Mark>);
    at = clue.to;
  });
  pieces.push(text.slice(at));
  return <>{pieces}</>;
}
