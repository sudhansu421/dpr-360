/**
 * The project (site) the user is working on. Remembered per organisation on
 * this device; falls back to the first project the user can see.
 */
import { useQuery } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Project = Tables<"projects">;

export const PROJECTS_QUERY_KEY = ["projects"] as const;

export function useProjects(orgId: string) {
  return useQuery({
    queryKey: [...PROJECTS_QUERY_KEY, orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });
}

interface CurrentProjectValue {
  projects: Project[];
  loading: boolean;
  current: Project | null;
  setCurrent: (projectId: string) => void;
}

const CurrentProjectContext = createContext<CurrentProjectValue | null>(null);

function storageKey(orgId: string) {
  return `dpr360.project.${orgId}`;
}

export function CurrentProjectProvider({
  orgId,
  children,
}: {
  orgId: string;
  children: ReactNode;
}) {
  const projectsQuery = useProjects(orgId);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      setSelectedId(window.localStorage.getItem(storageKey(orgId)));
    } catch {
      setSelectedId(null);
    }
  }, [orgId]);

  const setCurrent = useCallback(
    (projectId: string) => {
      setSelectedId(projectId);
      try {
        window.localStorage.setItem(storageKey(orgId), projectId);
      } catch {
        // storage may be blocked; the choice still holds for this visit
      }
    },
    [orgId],
  );

  const value = useMemo<CurrentProjectValue>(() => {
    const projects = projectsQuery.data ?? [];
    const current = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;
    return { projects, loading: projectsQuery.isPending, current, setCurrent };
  }, [projectsQuery.data, projectsQuery.isPending, selectedId, setCurrent]);

  return <CurrentProjectContext.Provider value={value}>{children}</CurrentProjectContext.Provider>;
}

export function useCurrentProject(): CurrentProjectValue {
  const value = useContext(CurrentProjectContext);
  if (!value) throw new Error("useCurrentProject must be used inside <CurrentProjectProvider>");
  return value;
}
