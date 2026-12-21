import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Send } from 'lucide-react';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { COMPANY } from '@/lib/company';
import { useLanguage } from '@/lib/i18n';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { tools } from '@/lib/tools';

// Set VITE_FEEDBACK_ENDPOINT (for example a Formspree form URL) to receive feedback.
const FEEDBACK_ENDPOINT = import.meta.env.VITE_FEEDBACK_ENDPOINT;

const Index = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useLanguage();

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
      <SiteHeader />

      <main>
        <section className="container mx-auto px-4 pb-20 pt-16 md:pt-24">
          <div className="max-w-3xl">
            <h1 className="mb-6 text-4xl font-bold leading-tight tracking-tight md:text-5xl">
              {t('hero.title')}{' '}
              <span className="text-highlight">{t('hero.highlight')}</span>
            </h1>
            <p className="mb-8 max-w-2xl text-lg text-muted-foreground">{t('hero.body')}</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" asChild>
                <Link to="/simple">{t('hero.simple')}</Link>
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate(user ? '/dashboard' : '/auth', { state: { tab: 'signup' } })}>
                {user ? t('hero.dashboard') : t('hero.account')}
              </Button>
            </div>
            <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full bg-highlight" aria-hidden="true" />
              {t('hero.beta')}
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

        {(COMPANY.telegramBot || COMPANY.whatsappNumber) && (
          <section className="border-t border-border">
            <div className="container mx-auto grid gap-6 px-4 py-16 md:grid-cols-[16rem_1fr] md:gap-12">
              <h2 className="text-2xl font-semibold tracking-tight">Check from your chat app</h2>
              <div className="max-w-2xl space-y-4">
                <p className="text-muted-foreground">
                  Forward any suspicious message, link, number or screenshot to Trustek and get an answer in seconds. Works in Hindi and English.
                </p>
                <div className="flex flex-wrap gap-3">
                  {COMPANY.whatsappNumber && (
                    <Button asChild>
                      <a href={`https://wa.me/${COMPANY.whatsappNumber}?text=Hi`} target="_blank" rel="noreferrer noopener">
                        <MessageCircle className="mr-2 h-4 w-4" /> Check on WhatsApp
                      </a>
                    </Button>
                  )}
                  {COMPANY.telegramBot && (
                    <Button asChild variant="outline">
                      <a href={`https://t.me/${COMPANY.telegramBot}`} target="_blank" rel="noreferrer noopener">
                        <Send className="mr-2 h-4 w-4" /> Check on Telegram
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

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
                it says so. See <Link to="/how-we-check" className="text-primary underline">how we check</Link> and our{' '}
                <Link to="/accuracy" className="text-primary underline">measured accuracy</Link>.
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

      <SiteFooter />
    </div>
  );
};

export default Index;
