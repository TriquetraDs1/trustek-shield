import { FormEvent, lazy, Suspense, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getTool } from '@/lib/tools';
import NotFound from '@/pages/NotFound';
// Loaded only when someone opens Website check, so the landing page stays small.
const WebsiteCheck = lazy(() => import('@/components/scan/WebsiteCheck').then((m) => ({ default: m.WebsiteCheck })));
const NewsCheck = lazy(() => import('@/components/scan/NewsCheck').then((m) => ({ default: m.NewsCheck })));
const ReviewCheck = lazy(() => import('@/components/scan/ReviewCheck').then((m) => ({ default: m.ReviewCheck })));
const MessageCheck = lazy(() => import('@/components/scan/MessageCheck').then((m) => ({ default: m.MessageCheck })));
const WORKING_TOOLS: Record<string, React.LazyExoticComponent<(props: { initialUrl?: string }) => JSX.Element>> = {
  'website-scanner': WebsiteCheck,
  'fake-news': NewsCheck,
  'review-analyzer': ReviewCheck,
  'message-check': MessageCheck,
};

/**
 * Shared page for every Trustek tool. The input form is real; the analysis itself
 * is not connected yet, so submitting shows an honest notice instead of a fake result.
 * Replace the body of `handleSubmit` with a call to the tool's backend when it exists.
 */
const ToolPage = () => {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const tool = getTool(slug);
  const [submitted, setSubmitted] = useState(false);

  if (!tool) {
    return <NotFound />;
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border print:hidden">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to dashboard
            </Link>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-3xl">
        {WORKING_TOOLS[tool.slug] ? (
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <tool.icon className={`h-6 w-6 ${tool.color}`} />
              {tool.title}
            </h1>
            <p className="mt-1 mb-8 text-muted-foreground">{tool.description}</p>
            <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
              {(() => {
                const Working = WORKING_TOOLS[tool.slug];
                return <Working initialUrl={tool.slug === 'website-scanner' ? params.get('url') ?? undefined : undefined} />;
              })()}
            </Suspense>
          </div>
        ) : (
        <Card>
          <CardHeader>
            <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
              <tool.icon className={`h-6 w-6 ${tool.color}`} />
            </div>
            <CardTitle>{tool.title}</CardTitle>
            <CardDescription>{tool.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="tool-input">{tool.inputLabel}</Label>
                {tool.inputType === 'url' ? (
                  <Input id="tool-input" name="input" type="url" placeholder={tool.inputPlaceholder} required />
                ) : (
                  <Textarea id="tool-input" name="input" rows={6} placeholder={tool.inputPlaceholder} required />
                )}
              </div>
              <Button type="submit" className="w-full">
                Analyze
              </Button>
            </form>

            {submitted && (
              <div role="status" className="mt-6 flex gap-3 rounded-md border border-border bg-muted/50 p-4 text-sm">
                <Info className="h-5 w-5 shrink-0 text-primary" />
                <p>
                  {tool.title} isn't connected to an analysis engine yet, so no result can be shown.
                  Check back soon.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
        )}
      </main>
    </div>
  );
};

export default ToolPage;
