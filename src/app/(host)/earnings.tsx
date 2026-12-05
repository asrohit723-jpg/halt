// Earnings tab: total for the chosen period, a bar chart (tap a bar for that day), summary tiles, a split by store
// and the list of earnings. Tapping an earning opens its details.
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "@/lib/text";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import EarningsChart from "@/components/EarningsChart";
import PayoutsCard from "@/components/PayoutsCard";
import PreviewBanner from "@/components/PreviewBanner";
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Hero,
  Segmented,
  SkeletonList,
  Small,
} from "@/components/ui";
import {
  buildBuckets,
  inPeriod,
  mainCurrency,
  sum,
  useEarnings,
  type EarningRow,
} from "@/lib/earnings";
import { dateTime, money } from "@/lib/format";
import { useHostSpots } from "@/lib/queries";
import { colors, radius, shadowSm, space, type } from "@/lib/theme";
import { useNow } from "@/lib/useNow";

type Period = "7" | "30" | "90";
const SHOWN = 8;

const statusTone = (s: string) =>
  (s === "available" ? "success" : s === "paid" ? "info" : "warning") as
    "success" | "info" | "warning";

function Tile({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 140,
        backgroundColor: colors.bg,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.border,
        padding: space.lg,
        gap: 4,
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: colors.accentSoft,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: space.xs,
        }}
      >
        <Ionicons name={icon} size={18} color={colors.accent} />
      </View>
      <Text
        style={{
          fontSize: 22,
          fontWeight: "800",
          color: colors.text,
          letterSpacing: -0.3,
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={type.small}>{label}</Text>
      {sub ? <Text style={type.tiny}>{sub}</Text> : null}
    </View>
  );
}

export default function Earnings() {
  const { t } = useTranslation();
  const spots = useHostSpots().data ?? [];
  const q = useEarnings();
  const now = useNow(60_000);
  const [period, setPeriod] = useState<Period>("30");
  const [sel, setSel] = useState<number | null>(null);
  const [shown, setShown] = useState(SHOWN);
  const days = Number(period);
  const all = q.data ?? [];
  const fallback = spots[0]?.market_code === "GB" ? "GBP" : "INR";
  const rows = inPeriod(all, days, now);
  const cur = mainCurrency(rows, mainCurrency(all, fallback));
  const mine = rows.filter((r) => r.currency === cur);
  const others = new Map<string, number>();
  for (const r of rows)
    if (r.currency !== cur)
      others.set(r.currency, (others.get(r.currency) ?? 0) + r.amount);
  const total = sum(mine);
  const bags = mine.reduce((a, r) => a + (r.booking?.bag_count ?? 0), 0);
  const avg = mine.length ? Math.round(total / mine.length / 100) * 100 : 0;
  const buckets = buildBuckets(mine, days, now);
  const weekly = days > 31;
  const byStatus = (s: string) => sum(mine.filter((r) => r.status === s));
  const picked = sel != null ? buckets[sel] : null;
  const pickedLabel = picked
    ? weekly
      ? t("hostMoney.weekOf", {
          date: new Date(picked.start).toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
          }),
        })
      : new Date(picked.start).toLocaleDateString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
        })
    : null;
  const peak = Math.max(0, ...buckets.map((b) => b.amount));
  const perStore = spots
    .map((s) => {
      const r = mine.filter((e) => e.booking?.spot_id === s.id);
      return { spot: s, amount: sum(r), count: r.length };
    })
    .sort((a, b) => b.amount - a.amount);
  const topStore = Math.max(1, ...perStore.map((p) => p.amount));
  const periodTitle = t(`hostMoney.last${period}`);
  const guestName = (r: EarningRow) =>
    r.booking?.traveller_first_name || t("hostMoney.guest");
  const storeName = (r: EarningRow) =>
    spots.find((s) => s.id === r.booking?.spot_id)?.name;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.bg }}
      edges={["top"]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: space.xl,
          paddingBottom: space.xxxl * 2,
          width: "100%",
          maxWidth: 720,
          alignSelf: "center",
        }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={() => {
              q.refetch();
            }}
          />
        }
      >
        <PreviewBanner />
        <Hero>{t("tabs.earnings")}</Hero>
        {spots.length > 1 ? (
          <Small style={{ marginBottom: space.sm }}>
            {t("hostStores.allStores", { count: spots.length })}
          </Small>
        ) : null}

        <PayoutsCard currency={cur} />

        <View style={{ marginTop: space.md, marginBottom: space.lg }}>
          <Segmented<Period>
            items={[
              { key: "7", label: t("hostMoney.p7") },
              { key: "30", label: t("hostMoney.p30") },
              { key: "90", label: t("hostMoney.p90") },
            ]}
            value={period}
            onChange={(p) => {
              setPeriod(p);
              setSel(null);
            }}
          />
        </View>

        {q.isLoading ? <SkeletonList count={2} /> : null}
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : null}

        {!q.isLoading && !q.error ? (
          <>
            {/* Total for the period */}
            <View
              style={{
                backgroundColor: colors.accent,
                borderRadius: radius.xl,
                padding: space.xl,
                gap: 4,
              }}
            >
              <Text
                style={{
                  color: "rgba(255,255,255,0.8)",
                  fontSize: 14,
                  fontWeight: "600",
                }}
              >{`${t("hostMoney.earned")} · ${periodTitle}`}</Text>
              <Text
                style={{
                  color: "#fff",
                  fontSize: 44,
                  lineHeight: 52,
                  fontWeight: "800",
                  letterSpacing: -1,
                }}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {money(total, cur)}
              </Text>
              <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
                {`${t("hostMoney.bookingsN", { count: mine.length })} · ${t("hostMoney.bagsN", { count: bags })}`}
              </Text>
              {[...others].map(([c, v]) => (
                <Text
                  key={c}
                  style={{
                    color: "#fff",
                    fontSize: 16,
                    fontWeight: "700",
                    marginTop: 2,
                  }}
                >
                  {money(v, c)}
                </Text>
              ))}
            </View>

            {/* Chart */}
            <View
              style={{
                marginTop: space.lg,
                backgroundColor: colors.bg,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.border,
                padding: space.lg,
              }}
            >
              <View
                style={{
                  minHeight: 48,
                  justifyContent: "center",
                  marginBottom: space.sm,
                }}
              >
                {picked ? (
                  <>
                    <Text style={type.small}>{pickedLabel}</Text>
                    <Text
                      style={{
                        fontSize: 22,
                        fontWeight: "800",
                        color: colors.text,
                      }}
                    >
                      {money(picked.amount, cur)}
                    </Text>
                    <Text style={type.tiny}>
                      {t("hostMoney.bookingsN", { count: picked.count })}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={[type.body, { fontWeight: "700" }]}>
                      {weekly ? t("hostMoney.perWeek") : t("hostMoney.perDay")}
                    </Text>
                    <Text style={type.tiny}>
                      {peak > 0
                        ? t("hostMoney.peak", { amount: money(peak, cur) })
                        : t("hostMoney.tapBar")}
                    </Text>
                  </>
                )}
              </View>
              <EarningsChart
                buckets={buckets}
                selected={sel}
                onSelect={setSel}
                maxLabel={money(Math.max(peak, 0), cur)}
              />
              {total === 0 ? (
                <Small style={{ textAlign: "center", marginTop: space.sm }}>
                  {t("hostMoney.nothingPeriod")}
                </Small>
              ) : null}
            </View>

            {/* Summary tiles */}
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: space.md,
                marginTop: space.lg,
              }}
            >
              <Tile
                icon="receipt-outline"
                label={t("hostMoney.bookings")}
                value={String(mine.length)}
                sub={t("hostMoney.inRange")}
              />
              <Tile
                icon="briefcase-outline"
                label={t("hostMoney.bagsStored")}
                value={String(bags)}
                sub={t("hostMoney.inRange")}
              />
              <Tile
                icon="trending-up-outline"
                label={t("hostMoney.avgBooking")}
                value={money(avg, cur)}
              />
            </View>
            <View
              style={{
                marginTop: space.md,
                backgroundColor: colors.bg,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.border,
                padding: space.lg,
              }}
            >
              <Text
                style={[
                  type.body,
                  { fontWeight: "700", marginBottom: space.md },
                ]}
              >
                {t("hostMoney.payoutStatus")}
              </Text>
              <View style={{ flexDirection: "row", gap: space.sm }}>
                {(["paid", "available", "on_hold"] as const).map((s) => {
                  const c =
                    s === "available"
                      ? colors.success
                      : s === "paid"
                        ? colors.info
                        : colors.warning;
                  const bg =
                    s === "available"
                      ? colors.successSoft
                      : s === "paid"
                        ? colors.infoSoft
                        : colors.warningSoft;
                  return (
                    <View
                      key={s}
                      style={{
                        flex: 1,
                        backgroundColor: bg,
                        borderRadius: radius.md,
                        padding: space.md,
                        gap: 2,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: c,
                          }}
                        />
                        <Text
                          style={{ color: c, fontSize: 13, fontWeight: "700" }}
                        >
                          {t(`earnings.${s}`)}
                        </Text>
                      </View>
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 16,
                          fontWeight: "800",
                        }}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {money(byStatus(s), cur)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Per store */}
            {spots.length > 1 ? (
              <View style={{ marginTop: space.xl }}>
                <Text style={[type.h3, { marginBottom: space.md }]}>
                  {t("hostMoney.byStore")}
                </Text>
                <View
                  style={{
                    backgroundColor: colors.bg,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    borderColor: colors.border,
                    padding: space.lg,
                    gap: space.lg,
                  }}
                >
                  {perStore.map((p) => (
                    <View key={p.spot.id} style={{ gap: 6 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          gap: space.md,
                        }}
                      >
                        <Text
                          style={[
                            type.body,
                            { fontWeight: "600", flexShrink: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {p.spot.name}
                        </Text>
                        <Text style={[type.body, { fontWeight: "700" }]}>
                          {money(p.amount, cur)}
                        </Text>
                      </View>
                      <View
                        style={{
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: colors.surface,
                          overflow: "hidden",
                        }}
                      >
                        <View
                          style={{
                            height: 8,
                            width: `${Math.round((p.amount / topStore) * 100)}%`,
                            borderRadius: 4,
                            backgroundColor: colors.accent,
                          }}
                        />
                      </View>
                      <Text style={type.tiny}>
                        {t("hostMoney.bookingsN", { count: p.count })}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Entries */}
            <Text
              style={[type.h3, { marginTop: space.xl, marginBottom: space.md }]}
            >
              {t("hostMoney.recent")}
            </Text>
            {!rows.length ? (
              <EmptyState text={t("earnings.empty")} icon="cash-outline" />
            ) : null}
            <View style={{ gap: space.sm }}>
              {rows.slice(0, shown).map((e) => (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: "/host/earning/[id]",
                      params: { id: e.id },
                    })
                  }
                  style={({ pressed }) => [
                    {
                      flexDirection: "row",
                      alignItems: "center",
                      gap: space.md,
                      backgroundColor: colors.bg,
                      borderRadius: radius.lg,
                      borderWidth: 1,
                      borderColor: colors.border,
                      padding: space.md,
                      opacity: pressed ? 0.7 : 1,
                    },
                    shadowSm,
                  ]}
                >
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 21,
                      backgroundColor: colors.accentSoft,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: colors.accent,
                        fontWeight: "800",
                        fontSize: 16,
                      }}
                    >
                      {guestName(e).slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[type.body, { fontWeight: "600" }]}
                      numberOfLines={1}
                    >
                      {`${guestName(e)} · ${t("hostMoney.bagsN", { count: e.booking?.bag_count ?? 0 })}`}
                    </Text>
                    <Small numberOfLines={1}>
                      {[
                        dateTime(e.created_at),
                        spots.length > 1 ? storeName(e) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Small>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Text style={[type.body, { fontWeight: "800" }]}>
                      {money(e.amount, e.currency)}
                    </Text>
                    <Chip
                      label={t(`earnings.${e.status}`)}
                      tone={statusTone(e.status)}
                    />
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.faint}
                  />
                </Pressable>
              ))}
            </View>
            {rows.length > shown ? (
              <Button
                title={t("hostMoney.showMore")}
                variant="secondary"
                onPress={() => setShown(shown + SHOWN)}
                style={{ marginTop: space.lg }}
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
