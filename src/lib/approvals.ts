import { usePendingPayments } from "@/lib/finance-data";
import { usePendingMrs, usePendingPos } from "@/lib/material-data";
import { useSession } from "@/lib/session";
import { usePendingDprs } from "@/lib/site-data";

/** Everything waiting for this user's approval, across DPRs, requests, POs and payments. */
export function usePendingApprovals() {
  const { can } = useSession();
  const dprs = usePendingDprs(can("dpr", "a"));
  const mrs = usePendingMrs(can("material", "a"));
  const pos = usePendingPos(can("purchase", "a"));
  const pays = usePendingPayments(can("payments", "a"));
  const counts = {
    dprs: dprs.data?.length ?? 0,
    mrs: mrs.data?.length ?? 0,
    pos: pos.data?.length ?? 0,
    payments: pays.data?.length ?? 0,
  };
  return { ...counts, total: counts.dprs + counts.mrs + counts.pos + counts.payments };
}
