/** Shown while a check runs: one honest line about what is happening, and a moving bar. */
export function Working({ children = "Loading…" }: { children?: React.ReactNode }) {
  return (
    <div role="status" className="max-w-md space-y-2 text-muted-foreground">
      <p>{children}</p>
      <div className="working" aria-hidden="true" />
    </div>
  );
}
