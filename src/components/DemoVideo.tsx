/**
 * The short demo on the home page. Put the files in public/demo/ and fill this in to show it;
 * while it is null the page has no gap. Files must be on our own site: the security headers block other hosts.
 */
interface Demo {
  src: string;
  poster: string;
  captions?: string;
  width: number;
  height: number;
}
const DEMO = null as Demo | null;

export function DemoVideo({ title }: { title: string }) {
  if (!DEMO) return null;
  return (
    <section id="demo" className="container px-4 pt-14 sm:px-6">
      <h2 className="text-3xl font-bold">{title}</h2>
      <video className="mt-5 h-auto w-full max-w-4xl rounded border border-border" controls playsInline preload="none" poster={DEMO.poster} width={DEMO.width} height={DEMO.height}>
        <source src={DEMO.src} type="video/mp4" />
        {DEMO.captions && <track kind="captions" src={DEMO.captions} srcLang="en" label="English" default />}
      </video>
    </section>
  );
}
