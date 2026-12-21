import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import ToolPage from "./pages/tools/ToolPage";
import NotFound from "./pages/NotFound";

// Public pages load on demand so the landing page stays small.
const Simple = lazy(() => import("./pages/Simple"));
const SharedReport = lazy(() => import("./pages/SharedReport"));
const PublicCheck = lazy(() => import("./pages/PublicCheck"));
const Alerts = lazy(() => import("./pages/Alerts"));
const About = lazy(() => import("./pages/info/About"));
const HowWeCheck = lazy(() => import("./pages/info/HowWeCheck"));
const Accuracy = lazy(() => import("./pages/info/Accuracy"));
const Privacy = lazy(() => import("./pages/info/Privacy"));
const Terms = lazy(() => import("./pages/info/Terms"));
const Security = lazy(() => import("./pages/info/Security"));
const Developers = lazy(() => import("./pages/info/Developers"));
const Business = lazy(() => import("./pages/info/Business"));
const Appeal = lazy(() => import("./pages/info/Appeal"));
const ReportNumber = lazy(() => import("./pages/info/ReportNumber"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <Toaster />
        <BrowserRouter>
          <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tools/:slug"
              element={
                <ProtectedRoute>
                  <ToolPage />
                </ProtectedRoute>
              }
            />
            <Route path="/simple" element={<Simple />} />
            <Route path="/r/:id" element={<SharedReport />} />
            <Route path="/check" element={<PublicCheck />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/about" element={<About />} />
            <Route path="/how-we-check" element={<HowWeCheck />} />
            <Route path="/accuracy" element={<Accuracy />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/security" element={<Security />} />
            <Route path="/developers" element={<Developers />} />
            <Route path="/business" element={<Business />} />
            <Route path="/appeal" element={<Appeal />} />
            <Route path="/report-number" element={<ReportNumber />} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
