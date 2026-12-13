import { useNavigate } from "@tanstack/react-router";

import { pageTarget, type NavPage } from "@/components/app/nav";

/** Navigate to a menu page (used by the page search). */
export function useOpenPage() {
  const navigate = useNavigate();
  return (page: NavPage) =>
    void navigate(pageTarget(page) as unknown as Parameters<typeof navigate>[0]);
}
