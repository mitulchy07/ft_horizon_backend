import type { ComponentProps, ReactNode } from "react";

export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";
const control = `min-h-11 w-full rounded-control border border-line bg-panel px-3 text-body text-ink aria-invalid:border-error-line read-only:bg-surface disabled:bg-surface disabled:opacity-60 ${focusRing}`;
const action = `inline-flex min-h-11 max-w-full items-center justify-center rounded-pill bg-action px-6 py-2 text-label font-medium text-on-action hover:underline disabled:opacity-60 aria-disabled:opacity-60 ${focusRing}`;

export function Container({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[90rem] px-4 sm:px-8 lg:px-12">{children}</div>;
}

export function Heading({ children, display = false }: { children: ReactNode; display?: boolean }) {
  return <h1 className={`wrap-anywhere text-section font-medium sm:text-page ${display ? "lg:text-display" : ""}`}>{children}</h1>;
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="min-w-0 space-y-4 rounded-card border border-line/45 bg-panel p-4 sm:p-6">{children}</section>;
}

export function Button(props: ComponentProps<"button">) {
  return <button className={action} {...props} />;
}

export function Link({ primary, ...props }: ComponentProps<"a"> & { primary?: boolean }) {
  const ordinary = `inline-flex min-h-11 max-w-full items-center rounded-control text-label font-medium text-ink underline-offset-4 hover:underline aria-[current=page]:underline ${focusRing}`;
  return <a className={primary ? action : ordinary} {...props} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1"><span className="text-label font-medium">{label}</span>{children}</label>;
}

export function Input(props: ComponentProps<"input">) {
  return <input className={control} {...props} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select className={control} {...props} />;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <p role={error ? "alert" : "status"} className={`rounded-card border-s-4 bg-surface p-3 ${error ? "border-error-line" : "border-accent"}`}>
      {children}
    </p>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-2 rounded-pill bg-surface px-3 py-1 text-label"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-action" />{children}</span>;
}

export function SearchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" className="size-5 shrink-0">
      <circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" />
    </svg>
  );
}
