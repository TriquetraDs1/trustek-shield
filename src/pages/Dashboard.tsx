import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Shield, Newspaper, Globe, Star, LogOut } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

const Dashboard = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  if (!user) {
    navigate('/auth');
    return null;
  }

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const features = [
    {
      icon: Newspaper,
      title: 'Fake News Detection',
      description: 'Analyze news articles for authenticity and credibility',
      color: 'text-primary',
    },
    {
      icon: Globe,
      title: 'Website Scanner',
      description: 'Verify website legitimacy and security',
      color: 'text-accent',
    },
    {
      icon: Star,
      title: 'Review Analyzer',
      description: 'Identify fake reviews and suspicious ratings',
      color: 'text-secondary',
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Shield className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">Trustek Shield</h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">Welcome, {user.name}</span>
            <ThemeToggle />
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4 mr-2" />
              Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold mb-4">Your Security Dashboard</h2>
          <p className="text-muted-foreground text-lg">
            Choose a tool to start protecting yourself online
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
          {features.map((feature) => (
            <Card 
              key={feature.title}
              className="hover:shadow-lg transition-all duration-300 hover:-translate-y-1 border-primary/20 bg-gradient-to-br from-card to-card/80"
            >
              <CardHeader>
                <div className={`w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4`}>
                  <feature.icon className={`h-6 w-6 ${feature.color}`} />
                </div>
                <CardTitle>{feature.title}</CardTitle>
                <CardDescription>{feature.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button className="w-full" variant="outline">
                  Launch Tool
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
};

export default Dashboard;
