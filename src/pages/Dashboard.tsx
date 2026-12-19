import { startTransition } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Shield, LogOut, ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { tools } from '@/lib/tools';

const Dashboard = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const handleLogout = () => {
    // Log out and leave in the same update; otherwise the dashboard's login guard
    // sees the logged-out user first and redirects to /auth instead of home.
    startTransition(() => {
      logout();
      navigate('/');
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto flex items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <Shield className="h-5 w-5 text-primary" />
            Trustek Shield
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:inline">{user?.email}</span>
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-4xl px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Hi {user?.name}</h1>
        <p className="mt-2 text-muted-foreground">Pick a check to run.</p>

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
