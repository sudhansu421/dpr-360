import type { ReactNode } from "react";
import logoUrl from "@/assets/nirvanta-logo.png";

export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white p-1 shadow-sm">
        <img src={logoUrl} alt="Nirvanta logo" className="size-full object-contain" />
      </div>
      <div className="leading-tight">
        <div className="font-semibold">Nirvanta</div>
        <div className="text-xs opacity-70">Construction site management</div>
      </div>
    </div>
  );
}

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <BrandMark />
        <div className="max-w-md space-y-4">
          <h2 className="text-3xl font-semibold leading-tight">
            Every site, every day, on one page.
          </h2>
          <p className="text-sidebar-foreground/75">
            Daily progress reports with photos, labour attendance, material and purchase, cash and
            vendor dues, with approvals.
          </p>
          <ul className="space-y-2 text-sm text-sidebar-foreground/75">
            <li>Role-based access for owners, engineers, accounts and labour</li>
            <li>DPR approval workflow with PDF print</li>
            <li>Progress and budget tracked against your BOQ</li>
          </ul>
        </div>
        <p className="text-xs text-sidebar-foreground/50">© {new Date().getFullYear()} Nirvanta</p>
      </aside>
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <BrandMark className="lg:hidden" />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export function FullPageMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function FullPageSpinner() {
  return (
    <div
      className="flex min-h-screen items-center justify-center"
      role="status"
      aria-label="Loading"
    >
      <div className="size-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
    </div>
  );
}
