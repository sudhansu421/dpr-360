import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { AuthLayout, FullPageSpinner } from "@/components/app/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/domain/errors";
import {
  isValidLoginName,
  normalizeLoginName,
  normalizeOrgCode,
  orgCodeProblem,
} from "@/lib/domain/login-identity";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/onboarding")({
  ssr: false,
  head: () => ({ meta: [{ title: "Set up your organisation · DPR 360" }] }),
  component: OnboardingPage,
});

type Availability = "idle" | "checking" | "available" | "taken";

function suggestLogin(email: string | undefined): string {
  const local = (email ?? "").split("@")[0] ?? "";
  const cleaned = local
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : "admin";
}

function OnboardingPage() {
  const navigate = useNavigate();
  const { ready, session, me, meLoading, refreshMe, signOut } = useSession();
  const [orgName, setOrgName] = useState("");
  const [orgCode, setOrgCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [loginName, setLoginName] = useState("");
  const [availability, setAvailability] = useState<Availability>("idle");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!session) void navigate({ to: "/login" });
    else if (me && !me.needs_onboarding) void navigate({ to: "/" });
  }, [ready, session, me, navigate]);

  useEffect(() => {
    if (!session) return;
    const meta = session.user.user_metadata as { full_name?: string } | undefined;
    setFullName((v) => v || meta?.full_name || "");
    setLoginName((v) => v || suggestLogin(session.user.email));
  }, [session]);

  const code = normalizeOrgCode(orgCode);
  const codeProblem = useMemo(() => (code ? orgCodeProblem(code) : null), [code]);

  useEffect(() => {
    if (!code || codeProblem) {
      setAvailability("idle");
      return;
    }
    setAvailability("checking");
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase.rpc("is_org_code_available", { p_code: code });
      if (!cancelled) setAvailability(error ? "idle" : data ? "available" : "taken");
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, codeProblem]);

  if (!ready || !session || meLoading || !me) return <FullPageSpinner />;

  if (!me.email_verified) {
    return (
      <AuthLayout
        title="Verify your email"
        subtitle={`Open the link we sent to ${session.user.email ?? "your email"}, then come back here.`}
      >
        <Button variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </AuthLayout>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (orgName.trim().length < 2) {
      toast.error("Enter your company name.");
      return;
    }
    if (codeProblem === "format") {
      toast.error("Organisation code must be 3 to 20 lowercase letters or digits.");
      return;
    }
    if (codeProblem === "reserved") {
      toast.error("That organisation code is reserved. Pick another.");
      return;
    }
    if (!isValidLoginName(loginName)) {
      toast.error("Login name must be 2 to 32 lowercase letters, digits, dot, dash or underscore.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("create_organization", {
        p_org_name: orgName.trim(),
        p_org_code: code,
        p_full_name: fullName.trim(),
        p_login_name: normalizeLoginName(loginName),
      });
      if (error) throw error;
      await supabase.rpc("record_login");
      await refreshMe();
      toast.success("Your organisation is ready.");
      await navigate({ to: "/" });
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Set up your organisation"
      subtitle="Your team will sign in as name@orgcode, using the code you pick here."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="ob-org">Company name</Label>
          <Input
            id="ob-org"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            placeholder="Sambhranta Construction"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ob-code">Organisation code</Label>
          <Input
            id="ob-code"
            value={orgCode}
            onChange={(e) => setOrgCode(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))}
            placeholder="sambhranta"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={20}
            required
          />
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {codeProblem === "format" && code.length > 0
              ? "3 to 20 lowercase letters or digits."
              : null}
            {codeProblem === "reserved" ? (
              <>
                <XCircle className="size-3.5 text-destructive" /> Reserved, pick another.
              </>
            ) : null}
            {availability === "checking" ? "Checking…" : null}
            {availability === "available" ? (
              <>
                <CheckCircle2 className="size-3.5 text-green-600" /> Available. Logins will look
                like ravi@{code}
              </>
            ) : null}
            {availability === "taken" ? (
              <>
                <XCircle className="size-3.5 text-destructive" /> Already taken.
              </>
            ) : null}
            {!code ? "Short and permanent. It can't be changed later." : null}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ob-name">Your full name</Label>
          <Input
            id="ob-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ob-login">Your login name</Label>
          <Input
            id="ob-login"
            value={loginName}
            onChange={(e) => setLoginName(e.target.value.toLowerCase())}
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          <p className="text-xs text-muted-foreground">
            You'll sign in with your email. This name shows on reports and the audit log.
          </p>
        </div>
        <Button
          type="submit"
          className="w-full"
          disabled={busy || availability === "taken" || availability === "checking"}
        >
          {busy ? "Setting up…" : "Create organisation"}
        </Button>
      </form>
    </AuthLayout>
  );
}
