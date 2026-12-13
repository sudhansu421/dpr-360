import type { ReactNode } from "react";
import logoUrl from "@/assets/nirvanta-logo.png";

const NAVY = "#0b2f5b";
const ORANGE = "#ec7d01";

/** Soft geometric backdrop for the brand half: faint navy and orange tiles plus a dot grid. */
function BrandBackdrop() {
  const tiles: Array<[number, number, number, string, number]> = [
    // x, y, size, colour, opacity
    [40, 30, 70, NAVY, 0.06],
    [120, 70, 46, NAVY, 0.08],
    [20, 140, 54, NAVY, 0.05],
    [170, 150, 34, ORANGE, 0.1],
    [90, 190, 62, NAVY, 0.05],
    [210, 40, 28, NAVY, 0.07],
    [60, 260, 30, ORANGE, 0.08],
    [250, 110, 52, NAVY, 0.04],
    [150, 280, 44, NAVY, 0.04],
    [300, 30, 36, NAVY, 0.04],
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(${NAVY}22 1.2px, transparent 1.3px)`,
          backgroundSize: "14px 14px",
          maskImage: "radial-gradient(ellipse 70% 60% at 0% 0%, black 10%, transparent 70%)",
          WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 0% 0%, black 10%, transparent 70%)",
        }}
      />
      <svg className="absolute -left-6 -top-6 h-[340px] w-[380px]" viewBox="0 0 380 340">
        {tiles.map(([x, y, size, color, opacity], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={size}
            height={size}
            rx={4}
            fill={color}
            opacity={opacity}
            transform={`rotate(45 ${x + size / 2} ${y + size / 2})`}
          />
        ))}
      </svg>
      <svg
        className="absolute -bottom-10 -right-10 h-[220px] w-[220px] opacity-70"
        viewBox="0 0 220 220"
      >
        {(
          [
            [110, 60, 50, 0.05],
            [60, 120, 40, 0.04],
            [140, 130, 60, 0.05],
          ] as Array<[number, number, number, number]>
        ).map(([x, y, size, opacity], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={size}
            height={size}
            rx={4}
            fill={NAVY}
            opacity={opacity}
            transform={`rotate(45 ${x + size / 2} ${y + size / 2})`}
          />
        ))}
      </svg>
      <div
        className="absolute bottom-0 left-0 h-1/2 w-full"
        style={{
          backgroundImage: `radial-gradient(${NAVY}18 1px, transparent 1.2px)`,
          backgroundSize: "12px 12px",
          maskImage: "radial-gradient(ellipse 60% 70% at 20% 100%, black 0%, transparent 70%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 60% 70% at 20% 100%, black 0%, transparent 70%)",
        }}
      />
    </div>
  );
}

function BrandPanel() {
  return (
    <aside className="relative overflow-hidden bg-gradient-to-br from-slate-50 via-white to-white px-6 py-8 sm:px-10 lg:flex lg:flex-col lg:justify-center lg:px-14 lg:py-16">
      <BrandBackdrop />
      <div className="relative space-y-5 lg:space-y-8">
        <div className="flex items-center gap-3 lg:gap-4">
          <img
            src={logoUrl}
            alt="Nirvanta logo"
            className="size-14 shrink-0 object-contain sm:size-16 lg:size-24"
          />
          <div className="leading-none">
            <div
              className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl"
              style={{ color: NAVY }}
            >
              Nirvanta
            </div>
            <div
              className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] sm:text-xs sm:tracking-[0.2em]"
              style={{ color: ORANGE }}
            >
              Construction site management
            </div>
          </div>
        </div>
        <p className="max-w-md text-base leading-relaxed text-slate-600 lg:text-lg">
          <span className="text-2xl font-medium lg:text-3xl" style={{ color: ORANGE }}>
            Build
          </span>{" "}
          with clarity on every site.{" "}
          <span className="hidden sm:inline">
            Daily progress, labour, material and cash for all your projects, tracked against your
            BOQ and approved in one place.
          </span>
        </p>
        <ul className="hidden space-y-2 text-sm text-slate-500 lg:block">
          {[
            "DPRs with site photos and PDF print",
            "Role-based access for your whole team",
            "Progress and budget against BOQ",
          ].map((item) => (
            <li key={item} className="flex items-center gap-2">
              <span className="size-1.5 rotate-45 rounded-[1px]" style={{ background: ORANGE }} />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </aside>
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#eceff3] p-3 sm:p-6 lg:p-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-[0_20px_60px_-20px_rgba(11,47,91,0.25)] lg:min-h-[600px] lg:grid-cols-2">
        <BrandPanel />
        <main className="relative flex items-center justify-center border-t border-slate-100 px-6 py-8 sm:px-10 lg:border-t-0 lg:px-14 lg:py-16 lg:shadow-[-30px_0_50px_-35px_rgba(11,47,91,0.35)]">
          <div className="w-full max-w-sm space-y-6 [&_button[type=submit]]:rounded-full">
            <div className="space-y-2">
              <h1 className="text-3xl font-light tracking-tight" style={{ color: ORANGE }}>
                {title}
              </h1>
              <div className="h-[3px] w-10 rounded-full" style={{ background: ORANGE }} />
              {subtitle ? <p className="pt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
            </div>
            {children}
          </div>
        </main>
      </div>
      <p className="mt-4 text-xs text-slate-500">© {new Date().getFullYear()} Nirvanta</p>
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
