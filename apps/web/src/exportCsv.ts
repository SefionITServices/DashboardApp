import type { DashboardResponse } from "@safon/shared";

function esc(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function download(filename: string, rows: (string | number | null)[][]): void {
  const csv = rows.map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const r2 = (v: number | null | undefined): number | "" => (v === null || v === undefined ? "" : Math.round(v * 100) / 100);

export function exportDailyCsv(data: DashboardResponse): void {
  const rows: (string | number | null)[][] = [
    ["date_utc", "payable_usd", "estimated_all_usd", "estimated_matched_usd", "delta_matched_usd", "delta_pct", "status"],
    ...data.series.map((s) => {
      const delta = s.payable === null ? null : s.estimateMatched - s.payable;
      const pct = delta === null || !s.payable ? null : (delta / s.payable) * 100;
      return [s.date, r2(s.payable), r2(s.estimateTotal), r2(s.estimateMatched), r2(delta), pct === null ? "" : Math.round(pct * 10) / 10, s.maturity];
    }),
  ];
  download(`safon-daily-${data.fromDate}-to-${data.toDate}.csv`, rows);
}

export function exportReconciliationCsv(data: DashboardResponse): void {
  const rows: (string | number | null)[][] = [
    ["network", "status", "payable_usd", "estimated_usd", "variance_usd", "variance_pct", "impressions", "requests", "filled", "fill_pct", "show_pct", "clicks", "payable_ecpm", "estimated_ecpm"],
    ...data.networks.map((n) => [n.name, n.state, r2(n.payableRevenue), r2(n.estimateRevenue), r2(n.varianceAbs), n.variancePct === null ? "" : Math.round(n.variancePct * 10) / 10, n.impressions ?? "", n.requests ?? "", n.filledRequests ?? "", n.fillRatePct === null ? "" : Math.round(n.fillRatePct * 10) / 10, n.showRatePct === null ? "" : Math.round(n.showRatePct * 10) / 10, n.clicks ?? "", r2(n.payableEcpm), r2(n.estimateEcpm)]),
    [],
    ["format_split"],
    ["network", "format", "payable_usd", "estimated_usd", "impressions"],
    ...data.networks.flatMap((n) => n.formats.map((f) => [n.name, f.label, r2(f.payableRevenue), r2(f.estimateRevenue), f.impressions ?? ""])),
  ];
  download(`safon-reconciliation-${data.fromDate}-to-${data.toDate}.csv`, rows);
}
