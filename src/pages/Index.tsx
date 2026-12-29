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
import { EXAMPLE, exampleText, SAMPLES } from "@/lib/example";
import { useLanguage } from "@/lib/i18n";
import { useReportText } from "@/lib/report/use-report-text";
import { tools } from "@/lib/tools";
import { SCAM_TYPES } from "../../supabase/functions/_shared/message/scamtypes.ts";

/** A sample scam message, set large, with the giveaways marked and explained. */
function Example({ onTry }: { onTry: (text: string) => void }) {
  const { t, lang } = useLanguage();
  const { parts, notes } = EXAMPLE[lang];
  let n = 0;
  return (
    <figure className="container px-4 pt-20 sm:px-6 sm:pt-28">
      <h2 className="text-3xl font-extrabold sm:text-5xl">{t("home.exampleTitle")}</h2>
      <div className="mt-8 grid items-center gap-x-16 gap-y-8 sm:mt-10 lg:grid-cols-[1.35fr_1fr]">
        <blockquote className="bubble bg-muted p-6 text-xl leading-[1.75] sm:p-10 sm:text-[1.75rem] sm:leading-[1.7]">
          {parts.map((part) =>
            typeof part === "string" ? (
              part
            ) : (
              <mark key={part.mark} className="rounded-[4px] bg-marigold box-decoration-clone px-1.5 py-0.5 text-marigold-foreground [overflow-wrap:anywhere]">
                {part.mark}
                <sup className="ml-1 text-[0.6em] font-bold">{++n}</sup>
              </mark>
            ),
          )}
        </blockquote>
        <figcaption>
          <ol className="list-decimal space-y-4 pl-6 text-lg marker:font-bold sm:text-xl">
            {notes.map((note) => (
              <li key={note} className="pl-1">
                {note}
              </li>
            ))}
          </ol>
          <Button type="button" variant="outline" className="mt-7" onClick={() => onTry(exampleText(lang))}>
            {t("home.exampleTry")}
          </Button>
        </figcaption>
      </div>
    </figure>
  );
}

/** Two checks, each shown with the kind of thing people paste into it and the part that gives it away. */
function MainChecks() {
  const { t, lang } = useLanguage();
  return (
    <section id="tools" className="container px-4 pt-20 sm:px-6 sm:pt-28">
      <h2 className="text-3xl font-extrabold sm:text-5xl">{t("home.tools")}</h2>
      <ul className="mt-8 grid gap-x-16 gap-y-12 sm:mt-10 md:grid-cols-2">
        {tools
          .filter((tool) => !tool.extra)
          .map((tool) => (
            <li key={tool.slug}>
              {tool.specimen && (
                <figure className="flex h-52 flex-col justify-center gap-3 rounded-bubble bg-muted px-6 sm:px-8">
                  <p className="text-xl font-semibold [overflow-wrap:anywhere] sm:text-2xl" lang="en">
                    <span className="text-muted-foreground">{tool.specimen.before}</span>
                    <mark className="rounded-[4px] bg-marigold box-decoration-clone px-1.5 text-marigold-foreground">{tool.specimen.key}</mark>
                  </p>
                  <figcaption>{lang === "hi" ? tool.specimen.noteHi : tool.specimen.note}</figcaption>
                </figure>
              )}
              <h3 className="mt-5 text-2xl font-bold sm:text-3xl">
                <Link to={`/tools/${tool.slug}`} className="text-primary underline underline-offset-4 hover:no-underline">
                  {lang === "hi" ? tool.titleHi : tool.title}
                </Link>
              </h3>
              <p className="mt-2 max-w-prose text-lg">{lang === "hi" ? tool.descriptionHi : tool.description}</p>
            </li>
          ))}
      </ul>
      <h3 className="mt-16 text-2xl font-bold">{t("home.extras")}</h3>
      <ul className="mt-4 divide-y divide-border border-y border-border">
        {tools
          .filter((tool) => tool.extra)
          .map((tool) => (
            <li key={tool.slug} className="grid gap-x-16 gap-y-1 py-4 sm:grid-cols-[12rem_1fr] sm:items-baseline">
              <Link to={`/tools/${tool.slug}`} className="text-lg font-semibold text-primary underline underline-offset-4 hover:no-underline">
                {lang === "hi" ? tool.titleHi : tool.title}
              </Link>
              <p className="max-w-3xl">{lang === "hi" ? tool.descriptionHi : tool.description}</p>
            </li>
          ))}
      </ul>
    </section>
  );
}

/** The five most common scams. Each opens to what happens next and what to do. */
function CommonScams() {
  const { t } = useLanguage();
  const tr = useReportText();
  return (
    <section className="container grid gap-x-16 gap-y-8 px-4 pt-20 sm:px-6 sm:pt-28 lg:grid-cols-[1fr_2fr]">
      <div>
        <h2 className="text-3xl font-extrabold sm:text-5xl">{t("home.scams")}</h2>
        <Link to="/scams" className="mt-5 inline-block text-lg text-primary underline underline-offset-4 hover:no-underline">
          {t("home.scamsMore")}
        </Link>
      </div>
      <div className="divide-y divide-border border-y border-border">
        {SCAM_TYPES.slice(0, 5).map((s, i) => (
          <details key={s.id} open={i === 0} className="opens">
            <summary className="py-5">
              <h3 className="text-2xl font-bold sm:text-[1.75rem]">{tr(s.label)}</h3>
            </summary>
            <dl className="grid gap-x-10 gap-y-4 pb-7 text-lg sm:grid-cols-2">
              {s.next && (
                <div>
                  <dt className="font-bold">{t("home.scamNext")}</dt>
                  <dd>{tr(s.next)}</dd>
                </div>
              )}
              <div>
                <dt className="font-bold">{t("home.scamDo")}</dt>
                <dd>{tr(s.advice)}</dd>
              </div>
            </dl>
          </details>
        ))}
      </div>
    </section>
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
      <SiteHeader home />
      <main>
        <section className="bg-hero text-hero-foreground">
          <div className="container px-4 pt-7 sm:px-6 sm:pt-10">
            <h1 className="text-[2.6rem] leading-[1.02] text-hero-title sm:text-6xl sm:leading-none xl:text-[4.1rem] xl:leading-[1.04]">
              {/* One sentence a line where there is room. */}
              {t("home.title")
                .split(/(?<=[.।]) /)
                .map((sentence) => (
                  <span key={sentence} className="xl:block">
                    {sentence}{" "}
                  </span>
                ))}
            </h1>
            <div className="mt-6 grid gap-x-14 gap-y-6 sm:mt-9 lg:grid-cols-[2fr_1fr]">
              <form id="check" onSubmit={submit} className="rounded-bubble bg-background p-4 text-foreground focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-foreground sm:p-6">
                <label htmlFor="home-input" className="block text-lg font-semibold">
                  {t("home.label")}
                </label>
                <Textarea id="home-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} required placeholder={t("simple.placeholder")} className="mt-1 resize-none rounded-none border-0 px-0 text-xl outline-none focus-visible:outline-none sm:text-2xl" />
                <Button type="submit" size="lg" className="mt-3 w-full text-xl sm:w-auto sm:px-14">
                  {t("simple.check")}
                </Button>
              </form>
              <div className="space-y-3 text-lg lg:self-end lg:text-xl">
                <p>{t("home.body")}</p>
                <p>{t("home.private")}</p>
              </div>
            </div>
          </div>
          <div className="mt-10 pb-10 sm:pb-14">
            <p className="container px-4 text-lg font-semibold sm:px-6">{t("home.try")}</p>
            {/* On a phone the messages scroll sideways, with the next one showing at the edge. */}
            <ul className="container mt-4 flex snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto px-4 py-1 sm:px-6 lg:grid lg:grid-cols-[1.45fr_1.05fr_1fr] lg:gap-5 lg:overflow-visible">
              {SAMPLES[lang].map((sample) => (
                <li key={sample.name} className="w-[82%] shrink-0 snap-start sm:w-[24rem] lg:w-auto">
                  <button
                    type="button"
                    onClick={() => check(sample.text)}
                    className="bubble w-full bg-background px-5 py-4 text-left text-foreground transition-transform duration-150 hover:-translate-y-1 motion-reduce:hover:translate-y-0"
                  >
                    <span className="block font-semibold text-primary underline underline-offset-4">{sample.name}</span>
                    <span className="mt-1.5 block leading-snug [overflow-wrap:anywhere]">{sample.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Example onTry={check} />

        <DemoVideo title={t("home.demo")} note={t("home.demoNote")} />

        <CommonScams />

        <ScanTotals />

        <MainChecks />

        {(COMPANY.telegramBot || COMPANY.whatsappNumber) && (
          <section className="container px-4 pt-20 sm:px-6 sm:pt-28">
            <h2 className="text-3xl font-extrabold sm:text-5xl">Check from your chat app</h2>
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

        <section className="container px-4 py-20 sm:px-6 sm:py-28">
          <h2 className="text-3xl font-extrabold sm:text-5xl">{t("home.limitsTitle")}</h2>
          <div className="mt-6">
            {lang === "hi" ? (
              <div className="max-w-3xl space-y-5 text-xl sm:text-2xl sm:leading-relaxed">
                <p>Trustek धोखे के संकेत ढूँढता है। यह साबित नहीं कर सकता कि कोई चीज़ सुरक्षित है। आज सुबह बनी धोखे वाली साइट हर जाँच से बच सकती है।</p>
                <p className="text-lg">
                  <Link to="/accuracy" className="text-primary underline underline-offset-4">हम कितनी बार ग़लत होते हैं</Link> और <Link to="/how-we-check" className="text-primary underline underline-offset-4">हम क्या-क्या देखते हैं</Link>, यहाँ पढ़ें।
                </p>
              </div>
            ) : (
              <div className="max-w-3xl space-y-5 text-xl sm:text-2xl sm:leading-relaxed">
                <p>Trustek looks for signs of a scam. It can't prove that something is safe. A scam site made this morning can pass every check we have.</p>
                <p className="text-lg">
                  You can read <Link to="/accuracy" className="text-primary underline underline-offset-4">how often we get it wrong</Link> and <Link to="/how-we-check" className="text-primary underline underline-offset-4">what we look at</Link>.
                </p>
              </div>
            )}
            <Button asChild size="lg" className="mt-8">
              <Link to="/simple">{t("home.checkNow")}</Link>
            </Button>
          </div>
        </section>

        <FeedbackForm />
      </main>
      <SiteFooter />
    </div>
  );
}
