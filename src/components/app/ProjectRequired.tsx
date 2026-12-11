import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useCurrentProject, type Project } from "@/lib/current-project";
import { useSession } from "@/lib/session";

/** Renders children with the current project, or a prompt when there is none yet. */
export function ProjectRequired({ children }: { children: (project: Project) => ReactNode }) {
  const { current, loading } = useCurrentProject();
  const { can } = useSession();
  if (loading) return <div className="h-40 animate-pulse rounded-lg bg-muted" />;
  if (!current) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        No project yet.{" "}
        {can("projects", "c") ? (
          <Link to="/projects" className="text-primary hover:underline">
            Add your first project
          </Link>
        ) : (
          "Ask your Admin to give you access to a project."
        )}
      </div>
    );
  }
  return <>{children(current)}</>;
}
