import { ReactNode, useEffect } from "react";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Header, a readable column and the footer. Used by the public pages. */
export function PageShell({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    document.title = `${title} | Trustek Shield`;
    return () => {
      document.title = "Trustek Shield: check links and messages for scams";
    };
  }, [title]);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className={"container flex-1 px-4 py-8 sm:px-6 sm:py-12"}>
        <div className={wide ? "" : "max-w-3xl"}>{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Long-form text styling for the information pages. */
export function Prose({ children }: { children: ReactNode }) {
  return <div className="max-w-2xl space-y-4 [&_a]:text-primary [&_a]:underline [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-6 [&_h3]:text-lg [&_h3]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc [&_ul]:space-y-1">{children}</div>;
}
