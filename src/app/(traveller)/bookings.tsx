// Bookings: Upcoming / Past tabs, a small trip summary, and past trips grouped by month as photo cards.
import { useState } from "react";
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/lib/text";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import BookingCard from "@/components/BookingCard";
import PreviewBanner from "@/components/PreviewBanner";
import {
  Button,
  EmptyState,
  ErrorState,
  Screen,
  Segmented,
  SkeletonList,
  SpotPhoto,
} from "@/components/ui";
import { cityOfTz, money, time } from "@/lib/format";
import { useMyBookings, type Booking } from "@/lib/queries";
import { colors, radius, shadow, shadowSm, space, type } from "@/lib/theme";
import GuestPrompt from "@/components/GuestPrompt";
import { useAuth } from "@/lib/auth";
import i18n from "@/i18n";

const ACTIVE = [
  "reserved",
  "confirmed",
  "checked_in",
  "partially_released",
  "overstay",
  "payment_failed",
];

/** Badge colours by outcome: green for done, red for problems, grey for the rest. */
function tone(status: string) {
  if (status === "released")
    return { bg: colors.successSoft, fg: colors.success };
  if (["cancelled", "rejected", "payment_failed", "disputed"].includes(status))
    return { bg: colors.dangerSoft, fg: colors.danger };
  return { bg: colors.surface, fg: colors.muted };
}

function monthOf(iso: string, tz: string) {
  try {
    return new Intl.DateTimeFormat(i18n.language, {
      month: "long",
      year: "numeric",
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 7);
  }
}

function dayOf(iso: string, tz: string) {
  try {
    return new Intl.DateTimeFormat(i18n.language, {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function PastCard({ b }: { b: Booking }) {
  const { t } = useTranslation();
  const tz = b.spots.timezone;
  const c = tone(b.status);
  return (
    <Pressable
      onPress={() => router.push(`/booking/${b.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        shadowSm,
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <SpotPhoto
        seed={b.spot_id}
        spotType={b.spots.type}
        height={88}
        style={{ width: 88 }}
      />
      <View style={{ flex: 1, gap: 3, justifyContent: "center" }}>
        <Text
          style={{ fontSize: 16, fontWeight: "700", color: colors.text }}
          numberOfLines={1}
        >
          {b.spots.name}
        </Text>
        <Text style={{ fontSize: 13, color: colors.muted }} numberOfLines={1}>
          {dayOf(b.drop_at, tz)} · {time(b.drop_at, tz)}–
          {time(b.released_at ?? b.collect_by, tz)}
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: space.sm,
            marginTop: 2,
          }}
        >
          <View style={[styles.badge, { backgroundColor: c.bg }]}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: c.fg }}>
              {t(`status.${b.status}`)}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.muted }}>
            <Ionicons name="briefcase-outline" size={12} color={colors.muted} />{" "}
            {t("common.bags", { count: b.bag_count })}
          </Text>
        </View>
      </View>
      <View
        style={{
          alignItems: "flex-end",
          justifyContent: "space-between",
          paddingVertical: 2,
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
          {b.final_amount != null ? money(b.final_amount, b.currency) : " "}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </View>
    </Pressable>
  );
}

/** A summary tile that can be tapped: grey card, maroon icon, a small chevron and a pressed state. */
function Stat({
  icon,
  text,
  onPress,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${text}. ${label}`}
      style={({ pressed }) => [
        styles.stat,
        pressed && {
          backgroundColor: colors.accentSoft,
          transform: [{ scale: 0.97 }],
        },
      ]}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Ionicons name={icon} size={18} color={colors.accent} />
        <Ionicons name="chevron-forward" size={14} color={colors.faint} />
      </View>
      <Text
        style={{ fontSize: 13, fontWeight: "600", color: colors.text }}
        numberOfLines={2}
      >
        {text}
      </Text>
    </Pressable>
  );
}

function Bookings() {
  const { t } = useTranslation();
  const q = useMyBookings();
  const all = q.data ?? [];
  // Bags already at a store come first, then upcoming drop-offs by time.
  const STORED = ["checked_in", "partially_released", "overstay", "payment_failed"];
  const active = all
    .filter((b) => ACTIVE.includes(b.status))
    .sort((a, b) => Number(STORED.includes(b.status)) - Number(STORED.includes(a.status)) || Date.parse(a.drop_at) - Date.parse(b.drop_at));
  const past = all.filter((b) => !ACTIVE.includes(b.status));
  const [tab, setTab] = useState<"upcoming" | "past" | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [citySheet, setCitySheet] = useState(false);
  const shown = tab ?? (active.length ? "upcoming" : "past");
  const done = past.filter((b) => b.status === "released");
  const bags = done.reduce((a, b) => a + b.bag_count, 0);
  const cityCounts = new Map<string, number>();
  for (const b of done)
    cityCounts.set(
      cityOfTz(b.spots.timezone),
      (cityCounts.get(cityOfTz(b.spots.timezone)) ?? 0) + 1,
    );
  const cityList = [...cityCounts.entries()].sort((x, y) => y[1] - x[1]);
  const cities = cityList.length;
  const pastShown = city
    ? past.filter((b) => cityOfTz(b.spots.timezone) === city)
    : past;

  // Past trips grouped by month, newest first.
  const groups: { month: string; items: Booking[] }[] = [];
  for (const b of [...pastShown].sort(
    (x, y) => Date.parse(y.drop_at) - Date.parse(x.drop_at),
  )) {
    const m = monthOf(b.drop_at, b.spots.timezone);
    const g = groups[groups.length - 1];
    if (g && g.month === m) g.items.push(b);
    else groups.push({ month: m, items: [b] });
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.bg }}
      edges={["top"]}
    >
      <ScrollView
        contentContainerStyle={{
          padding: space.xl,
          paddingBottom: 120,
          width: "100%",
          maxWidth: 720,
          alignSelf: "center",
        }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={() => void q.refetch()}
          />
        }
      >
        <PreviewBanner />
        <Text style={type.hero}>{t("tabs.bookings")}</Text>
        <Text style={[type.small, { marginTop: 2 }]}>{t("bookings.sub")}</Text>

        {q.isLoading ? (
          <View style={{ marginTop: space.xl }}>
            <SkeletonList count={3} height={104} />
          </View>
        ) : null}
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : null}

        {!q.isLoading && !all.length ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name="briefcase" size={34} color={colors.accent} />
            </View>
            <Text style={[type.h2, { textAlign: "center" }]}>
              {t("bookings.emptyTitle")}
            </Text>
            <Text
              style={[type.body, { textAlign: "center", color: colors.muted }]}
            >
              {t("bookings.emptyText")}
            </Text>
            <Button
              title={t("bookings.findSpot")}
              icon="search"
              onPress={() => router.push("/(traveller)/home")}
              style={{ alignSelf: "stretch", marginTop: space.md }}
            />
          </View>
        ) : null}

        {all.length ? (
          <>
            {done.length ? (
              <View style={styles.stats}>
                <Stat
                  icon="airplane-outline"
                  text={t("bookings.trips", { count: done.length })}
                  label={t("bookings.past")}
                  onPress={() => {
                    setCity(null);
                    setTab("past");
                  }}
                />
                <Stat
                  icon="briefcase-outline"
                  text={t("bookings.bagsStored", { count: bags })}
                  label={t("bookings.past")}
                  onPress={() => {
                    setCity(null);
                    setTab("past");
                  }}
                />
                <Stat
                  icon="location-outline"
                  text={t("bookings.cities", { count: cities })}
                  label={t("reviewUi.citiesTitle")}
                  onPress={() => setCitySheet(true)}
                />
              </View>
            ) : null}
            <View style={{ marginTop: space.xl, marginBottom: space.lg }}>
              <Segmented<"upcoming" | "past">
                items={[
                  {
                    key: "upcoming",
                    label: `${t("bookings.upcoming")}${active.length ? ` · ${active.length}` : ""}`,
                  },
                  {
                    key: "past",
                    label: `${t("bookings.past")}${past.length ? ` · ${past.length}` : ""}`,
                  },
                ]}
                value={shown}
                onChange={setTab}
              />
            </View>

            {shown === "upcoming" ? (
              active.length ? (
                active.map((b) => <BookingCard key={b.id} b={b} />)
              ) : (
                <EmptyState
                  icon="calendar-outline"
                  text={t("bookings.emptyText")}
                  action={
                    <Button
                      title={t("bookings.findSpot")}
                      variant="secondary"
                      onPress={() => router.push("/(traveller)/home")}
                    />
                  }
                />
              )
            ) : (
              <>
                {city ? (
                  <View style={styles.filterChip}>
                    <Ionicons name="location" size={14} color={colors.accent} />
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: "700",
                        color: colors.accent,
                      }}
                    >
                      {t("reviewUi.bookingsShowing", { city })}
                    </Text>
                    <Text style={{ color: colors.accent }}>·</Text>
                    <Pressable
                      onPress={() => setCity(null)}
                      accessibilityRole="button"
                      hitSlop={8}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "800",
                          color: colors.accent,
                          textDecorationLine: "underline",
                        }}
                      >
                        {t("reviewUi.bookingsClear")}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
                {groups.map((g) => (
                  <View key={g.month} style={{ marginBottom: space.lg }}>
                    <Text style={styles.month}>{g.month}</Text>
                    <View style={{ gap: space.md }}>
                      {g.items.map((b) => (
                        <PastCard key={b.id} b={b} />
                      ))}
                    </View>
                  </View>
                ))}
              </>
            )}
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={citySheet}
        transparent
        animationType="slide"
        onRequestClose={() => setCitySheet(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            accessibilityLabel={t("common.cancel")}
            style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.3)" }}
            onPress={() => setCitySheet(false)}
          />
          <View
            style={[
              {
                backgroundColor: colors.bg,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                paddingTop: space.lg,
                paddingBottom: space.xxl,
                maxHeight: "70%",
              },
              shadow,
            ]}
          >
            <Text style={[type.h2, { paddingHorizontal: space.xl }]}>
              {t("reviewUi.citiesTitle")}
            </Text>
            <Text
              style={[
                type.small,
                { paddingHorizontal: space.xl, marginBottom: space.md },
              ]}
            >
              {t("reviewUi.citiesHint")}
            </Text>
            <ScrollView
              contentContainerStyle={{
                paddingHorizontal: space.lg,
                gap: space.sm,
              }}
            >
              {cityList.map(([name, n]) => {
                const selected = city === name;
                return (
                  <Pressable
                    key={name}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setCity(name);
                      setTab("past");
                      setCitySheet(false);
                    }}
                    style={({ pressed }) => [
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: space.md,
                        padding: space.lg,
                        borderRadius: radius.md,
                        borderWidth: selected ? 1.5 : 1,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                      pressed && { backgroundColor: colors.surface },
                    ]}
                  >
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: colors.accentSoft,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Ionicons
                        name="location"
                        size={18}
                        color={colors.accent}
                      />
                    </View>
                    <Text style={[type.body, { flex: 1, fontWeight: "700" }]}>
                      {name}
                    </Text>
                    <Text style={type.small}>
                      {t("reviewUi.tripsIn", { count: n })}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.faint}
                    />
                  </Pressable>
                );
              })}
              {city ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setCity(null);
                    setCitySheet(false);
                  }}
                  style={{ alignItems: "center", padding: space.md }}
                >
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: "700",
                      color: colors.accent,
                    }}
                  >
                    {t("reviewUi.bookingsClear")}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    gap: space.md,
    padding: space.sm,
    paddingRight: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  stats: { flexDirection: "row", gap: space.sm, marginTop: space.lg },
  stat: {
    flex: 1,
    gap: 6,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    marginBottom: space.lg,
  },
  month: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: space.sm,
  },
  empty: {
    alignItems: "center",
    gap: space.md,
    marginTop: space.xxxl,
    paddingHorizontal: space.lg,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.sm,
  },
});

/** Guests see a sign-in prompt here; everything else needs an account. */
export default function BookingsScreen() {
  const { session } = useAuth();
  const { t } = useTranslation();
  if (!session)
    return (
      <Screen>
        <GuestPrompt
          icon="briefcase-outline"
          title={t("explore.guestBookingsTitle")}
          text={t("explore.guestBookingsText")}
        />
      </Screen>
    );
  return <Bookings />;
}
