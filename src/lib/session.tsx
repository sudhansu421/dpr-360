/**
 * Signed-in state for the whole app: the Supabase session plus the user's
 * organisation, role and settings (one call to public.get_my_context()).
 */
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { can, type Action, type ModuleKey, type Permissions } from "@/lib/domain/permissions";

export interface OrgSettings {
  address: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  logo_path: string | null;
  full_day_hours: number;
  half_day_hours: number;
  ot_rate: number;
  idle_minutes: number;
  approve_dpr: boolean;
  approve_mr: boolean;
  approve_po: boolean;
  approve_payment: boolean;
  time_zone: string;
}

export interface MyContext {
  signed_in: boolean;
  user_id?: string;
  email_verified?: boolean;
  needs_onboarding?: boolean;
  blocked?: "inactive" | "suspended" | null;
  is_platform_admin?: boolean;
  /** the organisation's calendar date, YYYY-MM-DD */
  today?: string;
  profile?: {
    id: string;
    full_name: string;
    login_name: string;
    email: string | null;
    phone: string | null;
    all_projects: boolean;
    worker_id: string | null;
  };
  org?: { id: string; name: string; org_code: string; status: string; plan: string };
  role?: { id: string; key: string; name: string; is_locked: boolean; permissions: Permissions };
  settings?: OrgSettings;
}

interface SessionValue {
  /** false until the stored session has been read in the browser */
  ready: boolean;
  session: Session | null;
  me: MyContext | null;
  meLoading: boolean;
  refreshMe: () => Promise<void>;
  can: (module: ModuleKey, action?: Action) => boolean;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export const ME_QUERY_KEY = ["me"] as const;

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;
  const meQuery = useQuery({
    queryKey: [...ME_QUERY_KEY, userId],
    enabled: ready && userId !== null,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_context");
      if (error) throw error;
      return data as unknown as MyContext;
    },
  });

  const me = userId ? (meQuery.data ?? null) : null;

  const refreshMe = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [queryClient]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      session,
      me,
      meLoading: userId !== null && meQuery.isPending,
      refreshMe,
      signOut,
      can: (module, action = "v") => (me?.blocked ? false : can(me?.role, module, action)),
    }),
    [ready, session, me, userId, meQuery.isPending, refreshMe, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/** The signed-in user's org context. Only call below the authenticated layout. */
export function useMe(): Required<Pick<MyContext, "profile" | "org" | "role" | "settings">> &
  MyContext {
  const { me } = useSession();
  if (!me?.profile || !me.org || !me.role || !me.settings) {
    throw new Error("useMe called outside the authenticated layout");
  }
  return me as Required<Pick<MyContext, "profile" | "org" | "role" | "settings">> & MyContext;
}
