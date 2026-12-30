import { ReactNode, useEffect } from "react";
import { cn } from "@/lib/utils";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

interface PageShellProps {
  /** For the browser tab. */
  title: string;
  /** Shown large at the top of the page, with the intro under it. */
  heading?: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  /** Something to put beside the page on a wide screen, and under it on a phone. */
  aside?: ReactNode;
  wide?: boolean;
  /** A smaller title, for when an answer is waiting right under it. */
  compact?: boolean;
  /** The answer to the title's question. It takes over the title's band, in the colour of the result. */
  answer?: { className: string; body: ReactNode };
}

/** Header, page title, a readable column and the footer. Used by every page but the home page. */
export function PageShell({ title, heading, intro, children, aside, wide = false, compact = false, answer }: PageShellProps) {
  useEffect(() => {
    document.title = `${title} | Trustek Shield`;
    return () => {
      document.title = "Trustek Shield: check links and messages for scams";
    };
  }, [title]);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="flex-1 pb-20 sm:pb-28">
        {heading && (
          <div className={answer ? cn("answer-band", answer.className) : "bg-muted print:bg-transparent"}>
            <div className={cn("container px-4 sm:px-6", answer ? "pb-9 pt-6 sm:pb-14 sm:pt-9" : compact ? "py-5" : "pb-8 pt-9 sm:pb-11 sm:pt-14")}>
              <h1 className={cn((compact || answer) && "text-2xl sm:text-3xl")}>{heading}</h1>
              {answer?.body}
              {intro && <div className="mt-4 max-w-2xl space-y-2 text-lg print:hidden">{intro}</div>}
            </div>
          </div>
        )}
        <div className={cn("container px-4 pt-8 sm:px-6 sm:pt-11", aside && "grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1fr)_17rem]")}>
          <div className={cn("min-w-0", !wide && "max-w-3xl")}>{children}</div>
          {aside && <aside className="print:hidden">{aside}</aside>}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Long-form text styling for the information pages. */
export function Prose({ children }: { children: ReactNode }) {
  return <div className="max-w-[42rem] space-y-4 text-lg [&:first-child>:first-child]:mt-0 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-12 [&_h2]:text-2xl [&_h2]:font-bold sm:[&_h2]:text-3xl [&_h3]:mt-6 [&_h3]:text-xl [&_h3]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc [&_ul]:space-y-2">{children}</div>;
}
