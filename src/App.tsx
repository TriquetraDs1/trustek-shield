import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense } from "react";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import ToolPage from "./pages/tools/ToolPage";
import NotFound from "./pages/NotFound";
import { LoadGuard } from "@/components/LoadGuard";
import { lazyPage } from "@/lib/lazy-page";

// Public pages load on demand so the landing page stays small.
const Simple = lazyPage(() => import("./pages/Simple"));
const SharedReport = lazyPage(() => import("./pages/SharedReport"));
const SavedReport = lazyPage(() => import("./pages/SavedReport"));
const PublicCheck = lazyPage(() => import("./pages/PublicCheck"));
const Alerts = lazyPage(() => import("./pages/Alerts"));
const Scams = lazyPage(() => import("./pages/Scams"));
const About = lazyPage(() => import("./pages/info/About"));
const HowWeCheck = lazyPage(() => import("./pages/info/HowWeCheck"));
const Accuracy = lazyPage(() => import("./pages/info/Accuracy"));
const Privacy = lazyPage(() => import("./pages/info/Privacy"));
const Terms = lazyPage(() => import("./pages/info/Terms"));
const Security = lazyPage(() => import("./pages/info/Security"));
const Developers = lazyPage(() => import("./pages/info/Developers"));
const Appeal = lazyPage(() => import("./pages/info/Appeal"));
const ReportNumber = lazyPage(() => import("./pages/info/ReportNumber"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <LoadGuard>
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
            <Route path="/appeal" element={<Appeal />} />
            <Route path="/report-number" element={<ReportNumber />} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </LoadGuard>
        </BrowserRouter>
  </QueryClientProvider>
);

export default App;
