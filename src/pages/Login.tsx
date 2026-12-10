import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authKeys, useAuthStatus } from "@/hooks/use-auth";
import { browserSupportsWebAuthn, registerPasskey, signInWithPasskey } from "@/lib/passkeys";
import { isDemoMode } from "@/demo/enabled";

type LoginState = { from?: string } | null;

function messageFor(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Authentication failed. Try again.";
}

export default function Login() {
  const status = useAuthStatus();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LoginState)?.from || "/";
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const auth = status.data?.data;
  const canUsePasskeys = typeof window !== "undefined" && browserSupportsWebAuthn();

  useEffect(() => {
    if (isDemoMode) return;
    if (auth && (!auth.required || auth.authenticated)) {
      navigate(from, { replace: true });
    }
  }, [auth, from, navigate]);

  if (isDemoMode) return <Navigate to="/" replace />;

  if (status.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Checking session…
      </div>
    );
  }

  if (status.isError || !auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <p className="max-w-sm text-center text-sm text-destructive">
          Cannot reach the Grimoire daemon. Check that it is running, then reload.
        </p>
      </div>
    );
  }

  async function complete(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: authKeys.status });
      navigate(from, { replace: true });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const enrolling = auth.enrollment_required;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Grimoire</h1>
          <p className="text-sm text-muted-foreground">
            {enrolling
              ? "Set up a passkey to protect this library. Use the one-time enrolment token from the daemon."
              : "Sign in with the passkey registered for this library."}
          </p>
        </div>

        {!canUsePasskeys ? (
          <p className="text-sm text-destructive">
            This browser does not support passkeys. Use a current browser on the same origin.
          </p>
        ) : enrolling ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void complete(() => registerPasskey(token.trim()));
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="enrollment-token">Enrolment token</Label>
              <Input
                id="enrollment-token"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="Paste the token from the daemon data directory"
                autoComplete="off"
                disabled={busy}
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy || !token.trim()}>
              {busy ? "Setting up…" : "Set up passkey"}
            </Button>
          </form>
        ) : (
          <Button
            className="w-full"
            disabled={busy}
            onClick={() => void complete(signInWithPasskey)}
          >
            {busy ? "Signing in…" : "Sign in with passkey"}
          </Button>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
