import { Navigate, useLocation, useOutlet } from "react-router-dom";
import { isDemoMode } from "@/demo/enabled";
import { useAuthStatus } from "@/hooks/use-auth";

export function RequireAuth() {
  const outlet = useOutlet();
  const location = useLocation();
  const status = useAuthStatus();

  if (isDemoMode) return outlet;

  if (status.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Checking session…
      </div>
    );
  }

  if (status.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <p className="max-w-sm text-center text-sm text-destructive">
          Cannot reach the Grimoire daemon. Check that it is running, then reload.
        </p>
      </div>
    );
  }

  const auth = status.data?.data;
  if (!auth?.required || auth.authenticated) return outlet;

  return (
    <Navigate
      to="/login"
      replace
      state={{ from: `${location.pathname}${location.search}` }}
    />
  );
}
