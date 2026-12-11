import { DPR_STATUS, type DprStatus } from "@/lib/domain/dpr";
import { cn } from "@/lib/utils";

const TONES = {
  warning: "bg-amber-100 text-amber-800 border-amber-200",
  success: "bg-green-100 text-green-800 border-green-200",
  danger: "bg-red-100 text-red-800 border-red-200",
} as const;

export function DprStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = DPR_STATUS[status as DprStatus] ?? DPR_STATUS.pending;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TONES[s.tone],
        className,
      )}
    >
      {s.label}
    </span>
  );
}
