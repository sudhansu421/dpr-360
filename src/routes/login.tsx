import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
          <Input
            id="identifier"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="ravi@yourcompany"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
        </div>
        {!forgot ? (
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        ) : null}
        {forgot ? (
          <Button type="button" className="w-full" onClick={() => void sendReset()}>
            Email me a reset link
          </Button>
        ) : (
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        )}
      </form>
      <div className="flex justify-between text-sm">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => setForgot((f) => !f)}
        >
          {forgot ? "Back to sign in" : "Forgot password?"}
        </button>
        <Link to="/signup" className="font-medium text-primary hover:underline">
          Register your company
        </Link>
      </div>
    </AuthLayout>
  );
}
