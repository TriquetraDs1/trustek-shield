import { Link } from 'react-router-dom';
import { Shield, ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { tools } from '@/lib/tools';

const Dashboard = () => {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto flex items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <Shield className="h-5 w-5 text-primary" />
            Trustek Shield
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="container mx-auto max-w-4xl px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">What do you want to check?</h1>
        <p className="mt-2 text-muted-foreground">No account needed.</p>

        <ul className="mt-10 divide-y divide-border rounded-lg border border-border bg-card">
          {tools.map((tool) => (
            <li key={tool.slug}>
              <Link
                to={`/tools/${tool.slug}`}
                className="group flex items-center gap-4 p-5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <tool.icon className={`h-5 w-5 shrink-0 ${tool.color}`} />
                <div className="flex-1">
                  <h2 className="font-medium">{tool.title}</h2>
                  <p className="text-sm text-muted-foreground">{tool.description}</p>
                </div>
                <span
                  className={`hidden rounded-full border px-2 py-0.5 text-xs sm:inline ${
                    tool.status === 'beta' ? 'border-primary/40 text-primary' : 'border-highlight/40 text-highlight'
                  }`}
                >
                  {tool.status === 'beta' ? 'Beta' : 'In development'}
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
};

export default Dashboard;
