import { useState } from "react";
import { AlertOctagon, AlertTriangle, Info, X } from "lucide-react";
import type { DashboardAlert } from "@safon/shared";
import { tokens } from "@safon/shared/tokens";

const LEVEL_CLS: Record<DashboardAlert["level"], string> = {
  bad: "border-l-bad bg-red-50 text-bad",
  warn: "border-l-warn bg-amber-50 text-warn",
  info: "border-l-estimate bg-stone-50 text-ink-muted",
};
const LEVEL_ICON: Record<DashboardAlert["level"], typeof Info> = {
  bad: AlertOctagon,
  warn: AlertTriangle,
  info: Info,
};

export function AlertBanner({ alerts }: { alerts: DashboardAlert[] }) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const visible = alerts.filter((a) => !dismissed.has(a.id));
  if (visible.length === 0) return null;
  return (
    <section aria-label="Alerts" className="space-y-2">
      {visible.map((a) => {
        const Icon = LEVEL_ICON[a.level];
        return (
          <div
            key={a.id}
            className={`flex items-start gap-2.5 border border-hairline border-l-4 px-4 py-3 ${LEVEL_CLS[a.level]}`}
            style={{ borderRadius: tokens.radius.md }}
            role={a.level === "bad" ? "alert" : undefined}
          >
            <Icon size={16} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-ink">{a.title}</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">{a.detail}</p>
            </div>
            <button
              type="button" aria-label="Dismiss alert"
              onClick={() => setDismissed((prev) => new Set(prev).add(a.id))}
              className="shrink-0 text-ink-faint transition hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </section>
  );
}
