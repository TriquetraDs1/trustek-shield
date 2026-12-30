/**
 * The 60-second demo on the home page: a tall cut for phones, a wide one for everything else.
 * Both are filmed from the site itself by scripts/demo/record.cjs. Run it again after a design change.
 * Files must be on our own site: the security headers block other hosts.
 */
const CUTS = [
  { name: "tall", width: 1080, height: 1920, className: "mx-auto max-w-sm sm:hidden" },
  { name: "wide", width: 1920, height: 1080, className: "hidden sm:block" },
];

/** What happens in the video, for people who can't see it. */
const DESCRIPTION =
  "A text says your electricity will be cut tonight unless you call a number and pay Rs 10. The message is pasted into Trustek, which answers: Likely dangerous. Very likely a scam. Don't click, reply, call back or pay. It says to call 1930 if you already paid, then shows why: the wording matches a common electricity disconnection scam and pushes you to act fast.";

export function DemoVideo({ title, note }: { title: string; note: string }) {
  return (
    <section id="demo" className="mt-20 bg-band text-band-foreground sm:mt-28">
      <div className="container grid items-center gap-x-14 gap-y-8 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1fr_2.3fr]">
      <div>
        <h2 className="text-3xl font-extrabold sm:text-5xl">{title}</h2>
        <p className="mt-4 max-w-prose text-lg text-band-foreground/80">{note}</p>
      </div>
      <p id="demo-description" lang="en" className="sr-only">
        {DESCRIPTION}
      </p>
      {CUTS.map((cut) => (
        <video
          key={cut.name}
          className={`h-auto w-full rounded-bubble ${cut.className}`}
          aria-label={title}
          aria-describedby="demo-description"
          controls
          muted
          playsInline
          preload="none"
          poster={`/demo/demo-${cut.name}.jpg`}
          width={cut.width}
          height={cut.height}
        >
          <source src={`/demo/demo-${cut.name}.mp4`} type="video/mp4" />
        </video>
      ))}
      </div>
    </section>
  );
}
