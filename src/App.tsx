import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import ToolPage from "./pages/tools/ToolPage";
import NotFound from "./pages/NotFound";

// Public pages load on demand so the landing page stays small.
const Simple = lazy(() => import("./pages/Simple"));
const SharedReport = lazy(() => import("./pages/SharedReport"));
const SavedReport = lazy(() => import("./pages/SavedReport"));
const PublicCheck = lazy(() => import("./pages/PublicCheck"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Scams = lazy(() => import("./pages/Scams"));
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
        <BrowserRouter>
          <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Index />} />
            {/* Trustek has no accounts; keep old login links working. */}
            <Route path="/auth" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/tools/:slug" element={<ToolPage />} />
            <Route path="/simple" element={<Simple />} />
            <Route path="/r/:id" element={<SharedReport />} />
            <Route path="/saved/:id" element={<SavedReport />} />
            <Route path="/check" element={<PublicCheck />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/scams" element={<Scams />} />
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
  </QueryClientProvider>
);

export default App;
