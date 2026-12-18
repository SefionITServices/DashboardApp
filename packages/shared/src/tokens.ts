/**
 * Design tokens — the anti-slop contract.
 * No gradients, no glass, no glow. One paper background, one ink,
 * semantic colour only for the two ledgers and variance status.
 * Web (Tailwind) and React Native both consume these values.
 */
export const tokens = {
  color: {
    paper: "#FAFAF9",
    surface: "#FFFFFF",
    ink: "#18181B",
    inkMuted: "#57534E",
    inkFaint: "#A8A29E",
    hairline: "#E7E5E4",
    hairlineStrong: "#D6D3D1",
    /** Payable truth — solid, primary */
    payable: "#047857",
    payableSoft: "#ECFDF5",
    /** Mediation estimate — slate, always dashed secondary */
    estimate: "#64748B",
    estimateSoft: "#F1F5F9",
    /** Variance semantics */
    bad: "#B91C1C",
    badSoft: "#FEF2F2",
    warn: "#B45309",
    warnSoft: "#FFFBEB",
    ok: "#047857",
    neutralSoft: "#F5F5F4",
  },
  radius: { sm: 6, md: 8, lg: 12 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  font: {
    sans: "Inter, ui-sans-system, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  /** Variance thresholds on SETTLED days (percent, estimate vs payable). */
  variance: { warnPct: 10, badPct: 25 },
} as const;

export type Tokens = typeof tokens;
