import { PageShell, Prose } from "@/components/layout/PageShell";
import { ReportNumberForm } from "@/components/scan/ReportNumberForm";

export default function ReportNumber() {
  return (
    <PageShell title="Report a scam number">
      <Prose>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Report a scam number or UPI ID</h1>
        <p>
          Got a scam call, SMS or payment request? Report the number or UPI ID here, and the next person who checks it with Trustek will see the warning. Please also
          report it to the government's <a href="https://sancharsaathi.gov.in/sfc/" target="_blank" rel="noreferrer noopener">Sanchar Saathi Chakshu</a> portal, which
          can block numbers.
        </p>
      </Prose>
      <div className="mt-8">
        <ReportNumberForm />
      </div>
    </PageShell>
  );
}
