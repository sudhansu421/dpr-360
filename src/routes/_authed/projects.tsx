import { createFileRoute, redirect } from "@tanstack/react-router";

/** Projects now live under Masters; old links land there. */
export const Route = createFileRoute("/_authed/projects")({
  beforeLoad: () => {
    throw redirect({ to: "/masters", search: { tab: "projects" } });
  },
});
