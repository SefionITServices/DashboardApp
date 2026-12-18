import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { RANGES, fmtPct, fmtUsd, fmtSignedUsd, type DashboardResponse, type RangeKey } from "@safon/shared";

/**
 * Safon Ads — mobile ledger view.
 * Same Dual-Ledger hierarchy as web, translated to stacked network cards:
 * the 12-column reconciliation matrix never gets squeezed onto a phone.
 * Design hexes mirror packages/shared/src/tokens.ts (kept inline so Metro
 * needs no monorepo watchFolders config in v1).
 */
const C = {
  paper: "#FAFAF9", surface: "#FFFFFF", ink: "#18181B", muted: "#57534E", faint: "#A8A29E",
  hairline: "#E7E5E4", payable: "#047857", estimate: "#64748B", bad: "#B91C1C", warn: "#B45309",
};

const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === "android" ? "http://10.0.2.2:3001" : "http://localhost:3001");
const RANGE_LABEL: Record<RangeKey, string> = { "7d": "7D", "14d": "14D", "30d": "30D", mtd: "MTD" };

function Screen() {
  const [range, setRange] = useState<RangeKey>("14d");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    fetch(`${API_BASE}/api/dashboard?range=${range}`)
      .then((r) => {
        if (!r.ok) throw new Error(`API ${r.status}`);
        return r.json() as Promise<DashboardResponse>;
      })
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(`Could not reach the API at ${API_BASE}. Is it running? (${e.message})`));
    return () => { alive = false; };
  }, [range]);

  const maxAbs = Math.max(1, ...(data?.networks.map((n) => Math.abs(n.varianceAbs ?? 0)) ?? [1]));

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <Text style={styles.kicker}>SAFON · REVENUE OPERATIONS</Text>
        <Text style={styles.title}>Ad revenue reconciliation</Text>
        <Text style={styles.sub}>Payable truth vs LevelPlay estimate · USD · UTC</Text>

        <View style={styles.pills}>
          {RANGES.map((r) => (
            <Pressable
              key={r} onPress={() => setRange(r)} accessibilityRole="tab" accessibilityState={{ selected: range === r }}
              style={[styles.pill, range === r && styles.pillActive]}
            >
              <Text style={[styles.pillText, range === r && styles.pillTextActive]}>{RANGE_LABEL[r]}</Text>
            </Pressable>
          ))}
          {data?.demo && <Text style={styles.demoBadge}>DEMO DATA</Text>}
        </View>

        {error && <Text style={styles.error}>{error}</Text>}
        {!data && !error && <ActivityIndicator color={C.payable} style={{ marginTop: 32 }} />}

        {data && (
          <>
            <View style={styles.strip}>
              <View style={styles.stripCell}>
                <Text style={[styles.stripLabel, { color: C.payable }]}>PAYABLE TRUTH</Text>
                <Text style={styles.stripValue}>{fmtUsd(data.summary.payableMatched)}</Text>
                <Text style={styles.stripNote}>Matched networks — what will actually be paid</Text>
              </View>
              <View style={[styles.stripCell, styles.stripCellBorder]}>
                <Text style={[styles.stripLabel, { color: C.estimate }]}>LEVELPLAY ESTIMATE</Text>
                <Text style={[styles.stripValue, { color: C.estimate }]}>{fmtUsd(data.summary.estimateMatched)}</Text>
                <Text style={styles.stripNote}>Same matched subset, mediation estimate</Text>
              </View>
              <View style={styles.stripCell}>
                <Text style={[styles.stripLabel, { color: C.faint }]}>DELTA (EST − PAYABLE)</Text>
                <Text style={styles.stripValue}>
                  {fmtSignedUsd(data.summary.varianceAbs)}{" "}
                  <Text style={styles.stripPct}>{fmtPct(data.summary.variancePct)}</Text>
                </Text>
                <Text style={styles.stripNote}>
                  Estimate-only unreconciled: {fmtUsd(data.summary.estimateOnlyUnreconciled)}
                </Text>
              </View>
            </View>

            <Text style={styles.section}>By network</Text>
            {data.networks.map((n) => {
              const tone = n.variancePct === null ? C.faint : Math.abs(n.variancePct) >= 25 ? C.bad : Math.abs(n.variancePct) >= 10 ? C.warn : C.payable;
              const barPct = n.varianceAbs === null ? 0 : Math.min(100, (Math.abs(n.varianceAbs) / maxAbs) * 100);
              return (
                <View key={n.networkId} style={styles.card}>
                  <View style={styles.cardRow}>
                    <Text style={styles.cardName}>{n.name}</Text>
                    <Text style={styles.cardState}>
                      {n.state === "OK" ? "Synced" : n.state === "PENDING_CREDENTIALS" ? "API key pending" : n.state === "SUNSET" ? "Ended 31 Dec 2026" : n.state.replace(/_/g, " ").toLowerCase()}
                    </Text>
                  </View>
                  <View style={styles.cardRow}>
                    <View>
                      <Text style={styles.miniLabel}>PAYABLE</Text>
                      <Text style={styles.miniValue}>{fmtUsd(n.payableRevenue)}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={styles.miniLabel}>ESTIMATE</Text>
                      <Text style={[styles.miniValue, { color: C.estimate }]}>{fmtUsd(n.estimateRevenue)}</Text>
                    </View>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${barPct}%`, backgroundColor: tone }]} />
                  </View>
                  <Text style={[styles.cardDelta, { color: tone }]}>
                    Delta {fmtSignedUsd(n.varianceAbs)} ({fmtPct(n.variancePct)})
                  </Text>
                </View>
              );
            })}

            <Text style={styles.footnote}>
              Estimates and payable figures are never summed. “—” means unknown / below reporting threshold / awaiting
              credentials, never $0. Settled-day gaps (T−2 and older) are the actionable ones.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Screen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper },
  page: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40 },
  kicker: { fontSize: 11, fontWeight: "700", letterSpacing: 1.8, color: C.faint },
  title: { fontSize: 24, fontWeight: "700", color: C.ink, marginTop: 4 },
  sub: { fontSize: 13, color: C.muted, marginTop: 2 },
  pills: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16, marginBottom: 14 },
  pill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surface },
  pillActive: { backgroundColor: C.ink, borderColor: C.ink },
  pillText: { fontSize: 13, fontWeight: "600", color: C.muted },
  pillTextActive: { color: "#FFFFFF" },
  demoBadge: { marginLeft: 4, fontSize: 11, fontWeight: "700", color: C.warn },
  error: { fontSize: 13, color: C.bad, backgroundColor: "#FEF2F2", padding: 12, borderRadius: 8 },
  strip: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, borderRadius: 12, overflow: "hidden" },
  stripCell: { padding: 16 },
  stripCellBorder: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.hairline },
  stripLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  stripValue: { fontSize: 26, fontWeight: "700", color: C.ink, marginTop: 4, fontVariant: ["tabular-nums"] },
  stripPct: { fontSize: 15, fontWeight: "600", color: C.muted },
  stripNote: { fontSize: 12, color: C.muted, marginTop: 3 },
  section: { fontSize: 13, fontWeight: "700", color: C.ink, marginTop: 20, marginBottom: 8 },
  card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  cardName: { fontSize: 15, fontWeight: "600", color: C.ink },
  cardState: { fontSize: 11, fontWeight: "600", color: C.muted },
  miniLabel: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8, color: C.faint, marginTop: 10 },
  miniValue: { fontSize: 17, fontWeight: "600", color: C.ink, fontVariant: ["tabular-nums"] },
  barTrack: { height: 4, backgroundColor: "#F5F5F4", borderRadius: 2, marginTop: 12, overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2 },
  cardDelta: { fontSize: 12, fontWeight: "600", marginTop: 6, fontVariant: ["tabular-nums"] },
  footnote: { fontSize: 12, lineHeight: 18, color: C.muted, marginTop: 10 },
});
