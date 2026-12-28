import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DemoVideo } from "@/components/DemoVideo";
import { ScanTotals } from "@/components/ScanTotals";
import { FeedbackForm } from "@/components/FeedbackForm";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { COMPANY } from "@/lib/company";
import { EXAMPLE, exampleText } from "@/lib/example";
import { useLanguage } from "@/lib/i18n";
import { tools } from "@/lib/tools";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";

/** A sample scam message with the giveaways marked and explained. */
function Example({ onTry }: { onTry: (text: string) => void }) {
  const { t, lang } = useLanguage();
  const { parts, notes } = EXAMPLE[lang];
  let n = 0;
  return (
    <figure className="rounded bg-background p-5 text-foreground sm:p-6">
      <h2 className="text-xl font-bold">{t("home.exampleTitle")}</h2>
      <blockquote className="mt-3 rounded rounded-bl-none bg-muted p-4 leading-loose">
        {parts.map((part) =>
          typeof part === "string" ? (
            part
          ) : (
            <mark key={part.mark} className="bg-marigold box-decoration-clone px-1 py-0.5 text-marigold-foreground">
              {part.mark}
              <sup className="ml-0.5 font-bold">{++n}</sup>
            </mark>
          ),
        )}
      </blockquote>
      <figcaption>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 marker:font-bold">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ol>
        <button type="button" className="mt-4 font-semibold text-primary underline underline-offset-4 hover:no-underline" onClick={() => onTry(exampleText(lang))}>
          {t("home.exampleTry")}
        </button>
      </figcaption>
    </figure>
  );
}

export default function Index() {
  const { t, lang } = useLanguage();
  const navigate = useNavigate();
  const [text, setText] = useState("");

  // Handed over in memory, not in the address, so a private message never lands in the browser history.
  const check = (value: string) => {
    if (value.trim()) void navigate("/simple", { state: { text: value } });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    check(text);
  };

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main>
        <section className="bg-band text-band-foreground">
          <div className="container grid items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
            <div>
              <h1 className="text-4xl font-extrabold leading-[1.1] sm:text-5xl">{t("home.title")}</h1>
              <p className="mt-4 max-w-xl text-lg">{t("home.body")}</p>
              <form onSubmit={submit} className="mt-6">
                <label htmlFor="home-input" className="mb-1.5 block font-semibold">
                  {t("home.label")}
                </label>
                <Textarea id="home-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} required className="border-transparent text-lg text-foreground" />
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <Button type="submit" size="lg" className="bg-marigold px-10 text-marigold-foreground hover:bg-marigold/90">
                    {t("simple.check")}
                  </Button>
                  <p className="max-w-sm">{t("home.private")}</p>
                </div>
              </form>
            </div>
            <Example onTry={check} />
          </div>
        </section>

        <DemoVideo title={t("home.demo")} note={t("home.demoNote")} />

        <section id="tools" className="container px-4 pt-14 sm:px-6">
          <h2 className="text-3xl font-bold">{t("home.tools")}</h2>
          <ul className="mt-5 grid gap-x-12 gap-y-7 sm:grid-cols-2">
            {tools.filter((tool) => !tool.extra).map((tool) => (
              <li key={tool.slug}>
                <Link to={`/tools/${tool.slug}`} className="font-display text-xl font-bold text-primary underline underline-offset-4 hover:no-underline">
                  {lang === "hi" ? tool.titleHi : tool.title}
                </Link>
                <p className="mt-1 max-w-prose">{lang === "hi" ? tool.descriptionHi : tool.description}</p>
              </li>
            ))}
          </ul>
        </section>

        {(COMPANY.telegramBot || COMPANY.whatsappNumber) && (
          <section className="container px-4 pt-14 sm:px-6">
            <h2 className="text-3xl font-bold">Check from your chat app</h2>
            <p className="mt-2 max-w-prose">Forward a suspicious message, link or number to Trustek and it replies there.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              {COMPANY.whatsappNumber && (
                <Button asChild>
                  <a href={`https://wa.me/${COMPANY.whatsappNumber}?text=Hi`} target="_blank" rel="noreferrer noopener">
                    Open WhatsApp
                  </a>
                </Button>
              )}
              {COMPANY.telegramBot && (
                <Button asChild variant="outline">
                  <a href={`https://t.me/${COMPANY.telegramBot}`} target="_blank" rel="noreferrer noopener">
                    Open Telegram
                  </a>
                </Button>
              )}
            </div>
          </section>
        )}

        <ScanTotals />

        <section className="container grid gap-x-14 gap-y-12 px-4 pt-14 sm:px-6 lg:grid-cols-[1.6fr_1fr]">
          <div>
            <h2 className="text-3xl font-bold">{t("home.scams")}</h2>
            <dl className="mt-4 divide-y divide-border border-y border-border">
              {SCAM_TYPES.slice(0, 5).map((s) => (
                <div key={s.id} className="gap-6 py-3 sm:grid sm:grid-cols-[14rem_1fr]">
                  <dt className="font-semibold">{s.label}</dt>
                  <dd>{s.advice}</dd>
                </div>
              ))}
            </dl>
            <Link to="/scams" className="mt-4 inline-block text-primary underline underline-offset-4 hover:no-underline">
              {t("home.scamsMore")}
            </Link>
          </div>
          <div>
            <h2 className="text-3xl font-bold">{t("home.limitsTitle")}</h2>
            {lang === "hi" ? (
              <div className="mt-4 space-y-3">
                <p>Trustek धोखे के संकेत ढूँढता है। यह साबित नहीं कर सकता कि कोई चीज़ सुरक्षित है। आज सुबह बनी धोखे वाली साइट हर जाँच से बच सकती है।</p>
                <p>
                  <Link to="/accuracy" className="text-primary underline">हम कितनी बार ग़लत होते हैं</Link> और <Link to="/how-we-check" className="text-primary underline">हम क्या-क्या देखते हैं</Link>, यहाँ पढ़ें।
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <p>Trustek looks for signs of a scam. It can't prove that something is safe. A scam site made this morning can pass every check we have.</p>
                <p>
                  You can read <Link to="/accuracy" className="text-primary underline">how often we get it wrong</Link> and <Link to="/how-we-check" className="text-primary underline">what we look at</Link>.
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="container px-4 pt-14 sm:px-6">
          <h2 className="text-2xl font-bold">{t("home.extras")}</h2>
          <ul className="mt-3 grid gap-x-12 gap-y-4 text-muted-foreground sm:grid-cols-2">
            {tools
              .filter((tool) => tool.extra)
              .map((tool) => (
                <li key={tool.slug}>
                  <Link to={`/tools/${tool.slug}`} className="font-semibold text-primary underline underline-offset-4 hover:no-underline">
                    {lang === "hi" ? tool.titleHi : tool.title}
                  </Link>
                  <p>{lang === "hi" ? tool.descriptionHi : tool.description}</p>
                </li>
              ))}
          </ul>
        </section>

        <FeedbackForm />
      </main>
      <SiteFooter />
    </div>
  );
}
