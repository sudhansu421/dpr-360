import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { AppShell } from "@/components/app/AppShell";
import { FullPageMessage, FullPageSpinner } from "@/components/app/AuthLayout";
import { Button } from "@/components/ui/button";
import { CurrentProjectProvider } from "@/lib/current-project";
import { useIdleSignOut } from "@/lib/use-idle-sign-out";
import { useSession } from "@/lib/session";

/** Every page behind sign-in. The session lives in the browser, so this layout renders on the client. */
export const Route = createFileRoute("/_authed")({
  ssr: false,
  component: AuthedLayout,
});

function AuthedLayout() {
  const navigate = useNavigate();
  const { ready, session, me, meLoading, signOut } = useSession();

  useEffect(() => {
    if (!ready) return;
    if (!session) void navigate({ to: "/login" });
    else if (me?.needs_onboarding) void navigate({ to: "/onboarding" });
  }, [ready, session, me, navigate]);

  useIdleSignOut(me?.settings?.idle_minutes ?? 0, Boolean(session && me?.profile));

  if (!ready || !session || meLoading || !me || me.needs_onboarding) return <FullPageSpinner />;

  if (me.blocked) {
    return (
      <FullPageMessage
        title={
          me.blocked === "inactive" ? "Your account is disabled" : "This organisation is suspended"
        }
      >
        <p className="text-sm text-muted-foreground">
          {me.blocked === "inactive"
            ? "Ask your Admin to activate your account."
            : "Contact Nirvanta support to restore access."}
        </p>
        <Button variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </FullPageMessage>
    );
  }

  if (!me.org || !me.profile) return <FullPageSpinner />;

  return (
    <CurrentProjectProvider orgId={me.org.id}>
      <AppShell>
        <Outlet />
      </AppShell>
    </CurrentProjectProvider>
  );
}
