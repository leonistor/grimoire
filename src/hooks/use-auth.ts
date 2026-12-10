import { useQuery } from "@tanstack/react-query";
import { getAuthStatus } from "@/lib/api";
import { isDemoMode } from "@/demo/enabled";

export const authKeys = {
  status: ["auth", "status"] as const,
};

export function useAuthStatus() {
  return useQuery({
    queryKey: authKeys.status,
    queryFn: getAuthStatus,
    enabled: !isDemoMode,
    retry: false,
    staleTime: 30_000,
  });
}
