import type { ReactNode } from "react";

import type { Action, ModuleKey } from "@/lib/domain/permissions";
import { useSession } from "@/lib/session";

/** Shows children only if the user's role allows it. RLS enforces the same rule on the data. */
export function RequirePerm({
  module,
  action = "v",
  children,
}: {
  module: ModuleKey;
  action?: Action;
  children: ReactNode;
}) {
  const { can } = useSession();
  if (!can(module, action)) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        Your role doesn't include access to this page. Ask your Admin if you need it.
      </div>
    );
  }
  return <>{children}</>;
}
