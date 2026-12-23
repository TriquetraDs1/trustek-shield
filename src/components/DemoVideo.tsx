/**
 * The 60-second demo on the home page: a tall cut for phones, a wide one for everything else.
 * Both are filmed from the site itself by scripts/demo/record.cjs. Run it again after a design change.
 * Files must be on our own site: the security headers block other hosts.
 */
const CUTS = [
  { name: "tall", width: 1080, height: 1920, className: "max-w-sm sm:hidden" },
  { name: "wide", width: 1920, height: 1080, className: "hidden max-w-4xl sm:block" },
];

/** What happens in the video, for people who can't see it. */
const DESCRIPTION =
  "A text says your electricity will be cut tonight unless you call a number and pay Rs 10. The message is pasted into Trustek, which answers: Likely dangerous. Very likely a scam. Don't click, reply, call back or pay. It says to call 1930 if you already paid, then shows why: the wording matches a common electricity disconnection scam and pushes you to act fast.";

export function DemoVideo({ title, note }: { title: string; note: string }) {
  return (
    <section id="demo" className="container px-4 pt-14 sm:px-6">
      <h2 className="text-3xl font-bold">{title}</h2>
      <p className="mt-2 max-w-prose">{note}</p>
      <p id="demo-description" lang="en" className="sr-only">
        {DESCRIPTION}
      </p>
      {CUTS.map((cut) => (
        <video
          key={cut.name}
          className={`mt-5 h-auto w-full rounded border border-border ${cut.className}`}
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
    </section>
  );
}
