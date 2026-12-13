import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, KeyRound, Lock, UserRound } from "lucide-react";
import { toast } from "sonner";

import { AuthLayout } from "@/components/app/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/domain/errors";
import { parseLoginIdentifier } from "@/lib/domain/login-identity";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/login")({
  ssr: false,
  head: () => ({ meta: [{ title: "Sign in · Nirvanta" }] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const { ready, session, refreshMe } = useSession();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  useEffect(() => {
    if (ready && session) void navigate({ to: "/" });
  }, [ready, session, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLoginIdentifier(identifier);
    if (!parsed) {
      toast.error("Enter your login as name@orgcode, or your admin email.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: parsed.email, password });
      if (error) throw error;
      await supabase.rpc("record_login");
      await refreshMe();
      await navigate({ to: "/" });
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const sendReset = async () => {
    const parsed = parseLoginIdentifier(identifier);
    if (!parsed || parsed.kind !== "email") {
      toast.error(
        "Password reset by email is for admins. Other users: ask your Admin to reset it.",
      );
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) toast.error(friendlyError(error));
    else toast.success("If that email has an account, a reset link is on its way.");
  };

  return (
    <AuthLayout title="Sign in" subtitle="Use name@orgcode from your Admin, or your admin email.">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="identifier">Login</Label>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="identifier"
              className="pl-10"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="ravi@yourcompany"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </div>
        </div>
        {!forgot ? (
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="password"
                type="password"
                className="pl-10"
                placeholder="Password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Enter your admin email above and we&apos;ll send a reset link. Other users: ask your
            Admin to reset your password.
          </p>
        )}
        <div className="flex justify-end text-sm">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => setForgot((f) => !f)}
          >
            {forgot ? "Back to sign in" : "Forgot password?"}
          </button>
        </div>
        {forgot ? (
          <Button type="button" className="w-full rounded-full" onClick={() => void sendReset()}>
            <KeyRound className="size-4" />
            Email me a reset link
          </Button>
        ) : (
          <Button type="submit" className="w-full gap-2 rounded-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            {busy ? null : (
              <span className="flex size-5 items-center justify-center rounded-full bg-white/25">
                <ArrowRight className="size-3.5" />
              </span>
            )}
          </Button>
        )}
      </form>
      <p className="text-center text-sm text-muted-foreground">
        New to Nirvanta?{" "}
        <Link to="/signup" className="font-medium text-primary hover:underline">
          Register your company
        </Link>
      </p>
    </AuthLayout>
  );
}
