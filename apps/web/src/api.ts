import { useQuery } from "@tanstack/react-query";
import type { DashboardResponse, RangeKey } from "@safon/shared";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3001";

async function fetchDashboard(range: RangeKey): Promise<DashboardResponse> {
  const res = await fetch(`${API_BASE}/api/dashboard?range=${range}`);
  if (!res.ok) throw new Error(`Dashboard API ${res.status}`);
  return (await res.json()) as DashboardResponse;
}

export function useDashboard(range: RangeKey) {
  return useQuery({
    queryKey: ["dashboard", range],
    queryFn: () => fetchDashboard(range),
    staleTime: 60_000,
    // Keep previous numbers on screen during range changes (no skeleton flicker).
    placeholderData: (prev) => prev,
  });
}
