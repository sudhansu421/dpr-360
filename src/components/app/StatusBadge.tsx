import { DPR_STATUS, type DprStatus } from "@/lib/domain/dpr";
import { MR_STATUS, PO_STATE, type MrStatus, type PoState, type Tone } from "@/lib/domain/purchase";
import { cn } from "@/lib/utils";

const TONES: Record<Tone, string> = {
  warning: "bg-amber-100 text-amber-800 border-amber-200",
  success: "bg-green-100 text-green-800 border-green-200",
  danger: "bg-red-100 text-red-800 border-red-200",
  info: "bg-sky-100 text-sky-800 border-sky-200",
  muted: "bg-muted text-muted-foreground border-border",
};

export function ToneBadge({
  label,
  tone,
  className,
}: {
  label: string;
  tone: Tone;
  className?: string | undefined;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TONES[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

export function DprStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = DPR_STATUS[status as DprStatus] ?? DPR_STATUS.pending;
  return <ToneBadge label={s.label} tone={s.tone} className={className} />;
}

export function MrStatusBadge({ status }: { status: string }) {
  const s = MR_STATUS[status as MrStatus] ?? MR_STATUS.pending;
  return <ToneBadge label={s.label} tone={s.tone} />;
}

export function PoStateBadge({ state }: { state: PoState }) {
  const s = PO_STATE[state];
  return <ToneBadge label={s.label} tone={s.tone} />;
}
