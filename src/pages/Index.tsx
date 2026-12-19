import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { Shield } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { tools } from '@/lib/tools';

// Set VITE_FEEDBACK_ENDPOINT (for example a Formspree form URL) to receive feedback.
const FEEDBACK_ENDPOINT = import.meta.env.VITE_FEEDBACK_ENDPOINT;

const Index = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [isSending, setIsSending] = useState(false);

  const handleFeedback = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    if (!FEEDBACK_ENDPOINT) {
      toast({
        title: "Feedback isn't connected yet",
        description: "Your message was not sent. Please try again later.",
        variant: "destructive",
      });
      return;
    }

    setIsSending(true);
    try {
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: formData.get('name'),
          email: formData.get('email'),
          message: formData.get('message'),
        }),
      });
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }
      toast({
        title: "Sent",
        description: "Thanks. We read every message.",
      });
      form.reset();
    } catch {
      toast({
        title: "Couldn't send feedback",
        description: "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <nav className="container mx-auto flex items-center justify-between px-4 py-4">
          <a href="/" className="flex items-center gap-2 font-semibold">
            <Shield className="h-5 w-5 text-primary" />
            Trustek Shield
          </a>
          <div className="flex items-center gap-2">
            <a href="#tools" className="hidden px-3 text-sm text-muted-foreground hover:text-foreground sm:inline">
              Tools
            </a>
            <a href="#feedback" className="hidden px-3 text-sm text-muted-foreground hover:text-foreground sm:inline">
              Feedback
            </a>
            <ThemeToggle />
            {user ? (
              <Button size="sm" onClick={() => navigate('/dashboard')}>
                Dashboard
              </Button>
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={() => navigate('/auth')}>
                  Log in
                </Button>
                <Button size="sm" onClick={() => navigate('/auth', { state: { tab: 'signup' } })}>
                  Sign up
                </Button>
              </>
            )}
          </div>
        </nav>
      </header>

      <main>
        <section className="container mx-auto px-4 pb-20 pt-16 md:pt-24">
          <div className="max-w-3xl">
            <h1 className="mb-6 text-4xl font-bold leading-tight tracking-tight md:text-5xl">
              Check a link, a news story or a review{' '}
              <span className="text-highlight">before you trust it.</span>
            </h1>
            <p className="mb-8 max-w-2xl text-lg text-muted-foreground">
              Trustek Shield runs plain, explainable checks on the things people get fooled by online. Each check
              shows you what it found and where, so you can make the call yourself.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" onClick={() => navigate(user ? '/dashboard' : '/auth', { state: { tab: 'signup' } })}>
                {user ? 'Open dashboard' : 'Create an account'}
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#tools">See the tools</a>
              </Button>
            </div>
            <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full bg-highlight" aria-hidden="true" />
              Early version: Website check and News check are in beta. Review check is coming next.
            </p>
          </div>
        </section>

        <section id="tools" className="scroll-mt-8 border-t border-border">
          <div className="container mx-auto px-4 py-16">
            <h2 className="mb-10 text-2xl font-semibold tracking-tight md:text-3xl">The tools</h2>
            <ol className="divide-y divide-border border-y border-border">
              {tools.map((tool, index) => (
                <li key={tool.slug} className="grid gap-2 py-8 md:grid-cols-[4rem_16rem_1fr] md:gap-6">
                  <span className="font-mono text-sm font-semibold text-highlight">0{index + 1}</span>
                  <div>
                    <h3 className="flex items-center gap-2 text-lg font-semibold">
                      <tool.icon className="h-4 w-4 text-primary" />
                      {tool.title}
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">{tool.description}</p>
                  </div>
                  <p className="text-muted-foreground">{tool.checks}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-border">
          <div className="container mx-auto grid gap-6 px-4 py-16 md:grid-cols-[16rem_1fr] md:gap-12">
            <h2 className="text-2xl font-semibold tracking-tight">Why evidence, not verdicts</h2>
            <div className="max-w-2xl space-y-4 text-muted-foreground">
              <p>
                A tool that just says "fake" or "safe" asks you to trust it blindly, which is the problem we're trying
                to solve. Automated checks also get things wrong: a brand-new scam site can pass every test.
              </p>
              <p>
                So every Trustek check lists the signals it looked at and links to the sources. When it can't tell,
                it says so.
              </p>
            </div>
          </div>
        </section>

        <section id="feedback" className="scroll-mt-8 border-t border-border">
          <div className="container mx-auto grid gap-10 px-4 py-16 md:grid-cols-[16rem_1fr] md:gap-12">
            <div>
              <h2 className="mb-3 text-2xl font-semibold tracking-tight">Tell us what to build first</h2>
              <p className="text-muted-foreground">
                Got a scam that fooled you, or a check you wish existed? Send it over.
              </p>
            </div>
            <form onSubmit={handleFeedback} className="max-w-xl space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="name" className="text-sm font-medium">Name</label>
                  <Input id="name" name="name" autoComplete="name" required />
                </div>
                <div className="space-y-2">
                  <label htmlFor="email" className="text-sm font-medium">Email</label>
                  <Input id="email" name="email" type="email" autoComplete="email" required />
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="message" className="text-sm font-medium">Message</label>
                <Textarea id="message" name="message" rows={5} required />
              </div>
              <Button type="submit" disabled={isSending}>
                {isSending ? 'Sending...' : 'Send'}
              </Button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="container mx-auto flex flex-col gap-2 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:justify-between">
          <p>&copy; {new Date().getFullYear()} Trustek Shield</p>
          <a href="#feedback" className="hover:text-foreground">Contact</a>
        </div>
      </footer>
    </div>
  );
};

export default Index;
