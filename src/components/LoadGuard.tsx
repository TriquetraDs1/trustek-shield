import { Component, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";

/** Shown in place of a page, or with `inside` a part of one, that couldn't load. Without it the whole site would go blank. */
export function LoadGuard({ inside = false, children }: { inside?: boolean; children: ReactNode }) {
  const { key } = useLocation();
  return (
    <Guard place={key} fallback={<DidNotLoad inside={inside} />}>
      {children}
    </Guard>
  );
}

class Guard extends Component<{ place: string; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidUpdate(before: { place: string }) {
    if (this.state.failed && before.place !== this.props.place) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function DidNotLoad({ inside }: { inside: boolean }) {
  const { t } = useLanguage();
  const kept = Boolean((useLocation().state as { text?: string } | null)?.text);
  const body = (
    <div role="alert" className="space-y-5 text-lg">
      <p>
        {t("load.body")} {kept && t("load.kept")}
      </p>
      <Button size="lg" onClick={() => window.location.reload()}>
        {t("load.retry")}
      </Button>
    </div>
  );
  if (inside) return body;
  return (
    <PageShell title={t("load.title")} heading={t("load.title")}>
      {body}
    </PageShell>
  );
}
