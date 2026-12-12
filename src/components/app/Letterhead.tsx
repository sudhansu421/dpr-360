import type { ReactNode } from "react";

import { useOrgLogoUrl } from "@/lib/org-logo";
import { useMe } from "@/lib/session";

/** Company name, logo and contact line, as printed at the top of DPRs, POs and reports. */
export function Letterhead({ right }: { right?: ReactNode }) {
  const me = useMe();
  const s = me.settings;
  const logo = useOrgLogoUrl();
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
      <div className="flex items-start gap-3">
        {logo.data ? (
          <img
            src={logo.data}
            alt=""
            className="h-12 w-auto max-w-[9rem] object-contain print:h-14"
          />
        ) : null}
        <div>
          <div className="text-lg font-bold">{me.org.name}</div>
          <div className="max-w-md text-xs text-muted-foreground">
            {[s.address, s.phone, s.email].filter(Boolean).join(" · ")}
            {s.gstin ? ` · GSTIN ${s.gstin}` : ""}
          </div>
        </div>
      </div>
      {right ? <div className="text-right">{right}</div> : null}
    </header>
  );
}
