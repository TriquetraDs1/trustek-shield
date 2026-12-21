import { ReactNode, useEffect } from "react";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Header, a readable column and the footer. Used by the public pages. */
export function PageShell({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    document.title = `${title} | Trustek Shield`;
    return () => {
      document.title = "Trustek Shield | Spot fake news, websites and reviews";
    };
  }, [title]);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className={`container mx-auto flex-1 px-4 py-12 ${wide ? "max-w-5xl" : "max-w-3xl"}`}>{children}</main>
      <SiteFooter />
    </div>
  );
}

/** Long-form text styling for the information pages. */
export function Prose({ children }: { children: ReactNode }) {
  return <div className="space-y-4 text-muted-foreground [&_a]:text-primary [&_a]:underline [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-foreground [&_li]:ml-5 [&_ol]:list-decimal [&_strong]:text-foreground [&_ul]:list-disc">{children}</div>;
}
