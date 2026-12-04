// My spot: today's status ("Closed today"), hours, capacity, offer, price, photos. Closing or shortening hours
// while bags are inside or bookings are arriving asks for a handover time or to move the arriving bookings.
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import HoursEditor, { type HoursValue } from "@/components/HoursEditor";
import PreviewBanner from "@/components/PreviewBanner";
import {
  ClosureSheet,
  OfferCard,
  SectionHeader,
  SettingsCard,
  TodayCard,
  type Conflict,
} from "@/components/SpotSettings";
import StoreSwitcher, { spotStatus } from "@/components/StoreSwitcher";
import {
  Banner,
  Body,
  Button,
  Card,
  ErrorState,
  Hero,
  ListGroup,
  ListRow,
  Row,
  Screen,
  SkeletonList,
  Small,
  SpotPhoto,
  Stepper,
  Title,
} from "@/components/ui";
import { callFn, newRequestId } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { money, time } from "@/lib/format";
import { spotPricing } from "@shared/pricing.ts";
import { switchMode } from "@/lib/mode";
import { useRoles } from "@/lib/roles";
import { takePhoto } from "@/lib/photo";
import { useHostSpot, useMarkets } from "@/lib/queries";
import { localDateString } from "@shared/ranking.ts";
import { colors, radius, space } from "@/lib/theme";
import { useNow } from "@/lib/useNow";

/** Same hours, whatever the order or seconds: used to show Save only when something changed. */
const hoursKey = (v: HoursValue) =>
  v.is24h
    ? "24h"
    : [...v.hours]
        .sort((a, b) => a.weekday - b.weekday)
        .map((h) => `${h.weekday}${h.opens.slice(0, 5)}${h.closes.slice(0, 5)}`)
        .join("|");

export default function MySpot() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const roles = useRoles();
  const q = useHostSpot();
  const qc = useQueryClient();
  const spot = q.data?.spot;
  const [hours, setHours] = useState<HoursValue | null>(null);
  const [capacity, setCapacity] = useState(10);
  const [offer, setOffer] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const markets = useMarkets();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{
    text: string;
    tone: "success" | "danger" | "warning";
  } | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [handover, setHandover] = useState(() => new Date(0));
  // "Closed today" flips instantly; the server answer confirms it (or we flip back).
  const [closedOpt, setClosedOpt] = useState<boolean | null>(null);
  const taps = useRef(0);
  const now = useNow();

  // Load the form from the spot when it first arrives (or the host switches spots).
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (spot && loadedId !== spot.id) {
    setLoadedId(spot.id);
    setHours({
      is24h: spot.is_24h,
      hours: (spot.spot_hours ?? []).map((h: any) => ({
        weekday: h.weekday,
        opens: h.opens.slice(0, 5),
        closes: h.closes.slice(0, 5),
      })),
    });
    setCapacity(spot.capacity);
    setOffer(spot.offer_text ?? "");
    setPrice(spot.price_first_block ?? null);
    setMsg(null);
    setConflict(null);
    setClosedOpt(null);
  }

  /** One save. A fresh request id every time, so a retry after a failure is never answered "still working". */
  async function run(
    patch: Record<string, unknown>,
    key: string,
    quiet = false,
  ): Promise<"ok" | "conflict" | "failed"> {
    setBusy(key);
    setMsg(null);
    try {
      const res = await callFn<{ spot?: any }>(
        "spot_upsert",
        { spot_id: spot.id, ...patch },
        { requestId: newRequestId() },
      );
      if (res?.spot)
        qc.setQueryData(
          ["host", "spot", session?.user.id, spot.id],
          (old: any) => ({
            ...(old ?? {}),
            ...res,
            urls: { ...(old?.urls ?? {}), ...(res as any).urls },
          }),
        );
      qc.invalidateQueries({ queryKey: ["host"] }); // refresh in the background, never waited on
      if (!quiet) {
        setMsg({ text: t("host.saved"), tone: "success" });
        setTimeout(
          () => setMsg((m) => (m?.tone === "success" ? null : m)),
          2500,
        );
      }
      return "ok";
    } catch (e: any) {
      if (e.code === "active_bookings" || e.code === "cant_close") {
        setHandover(new Date(Date.now() + 2 * 3_600_000));
        setConflict({
          patch,
          bags: e.details?.bags_inside ?? 0,
          bookings: e.details?.bookings_arriving ?? 0,
        });
        return "conflict";
      }
      setMsg({ text: e.message, tone: "danger" });
      return "failed";
    } finally {
      setBusy(null);
    }
  }

  async function toggleClosed(v: boolean) {
    const tap = ++taps.current;
    setClosedOpt(v);
    const r = await run({ closed_today: v }, "closed", true);
    if (r !== "ok" || tap === taps.current) setClosedOpt(null);
  }

  async function confirmClosure(extra: {
    handover_until?: string;
    move_bookings?: boolean;
  }) {
    const c = conflict;
    if (!c) return;
    setConflict(null);
    const closing = c.patch.closed_today === true;
    const tap = ++taps.current;
    if (closing) setClosedOpt(true);
    const r = await run({ ...c.patch, ...extra }, closing ? "closed" : "hours");
    if (r !== "ok" || tap === taps.current) setClosedOpt(null);
  }

  if (q.isLoading)
    return (
      <Screen>
        <StoreSwitcher />
        <SkeletonList />
      </Screen>
    );
  if (q.error)
    return (
      <Screen>
        <StoreSwitcher />
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  if (!spot || !hours) {
    return (
      <Screen>
        <Title>{t("tabs.mySpot")}</Title>
        {roles.isTraveller ? (
          <Button
            title={t("host.switchToTraveller")}
            variant="secondary"
            onPress={() => switchMode(session?.user.id, "traveller")}
          />
        ) : null}
      </Screen>
    );
  }
  const today = localDateString(now, spot.timezone);
  const closedToday = closedOpt ?? spot.closed_today_date === today;
  const urls = q.data?.urls ?? {};
  const savedHours: HoursValue = {
    is24h: spot.is_24h,
    hours: (spot.spot_hours ?? []).map((h: any) => ({
      weekday: h.weekday,
      opens: h.opens.slice(0, 5),
      closes: h.closes.slice(0, 5),
    })),
  };
  const hoursChanged = hoursKey(hours) !== hoursKey(savedHours);

  return (
    <Screen>
      <PreviewBanner />
      <StoreSwitcher />
      <SpotPhoto
        uri={spot.storefront_photo ? urls[spot.storefront_photo] : null}
        spotType={spot.type}
        height={180}
        badge={spotStatus(spot.status, t).label}
      />
      <Hero style={{ marginTop: space.lg, marginBottom: 4 }}>{spot.name}</Hero>
      <Small style={{ marginBottom: space.lg }}>
        {spot.spot_private?.address ?? spot.landmark ?? ""}
      </Small>
      {spot.status === "pending" ? (
        <Banner tone="warning" text={t("hostStores.pendingBanner")} />
      ) : null}
      {spot.status === "suspended" ? (
        <Banner tone="danger" text={t("hostStores.pausedBanner")} />
      ) : null}
      {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}

      <TodayCard closed={closedToday} onToggle={toggleClosed} />

      <SectionHeader
        title={t("host.hours")}
        subtitle={t("host.localTime", {
          time: time(now, spot.timezone),
          tz: spot.timezone,
        })}
      />
      <SettingsCard>
        <HoursEditor value={hours} onChange={setHours} />
        {hoursChanged ? (
          <View style={{ gap: space.xs }}>
            <Button
              title={t("common.save")}
              loading={busy === "hours"}
              onPress={() =>
                run(
                  hours.is24h
                    ? { is_24h: true }
                    : { is_24h: false, hours: hours.hours },
                  "hours",
                )
              }
            />
            <Button
              title={t("hostSpot.undo")}
              variant="ghost"
              onPress={() => setHours(savedHours)}
            />
          </View>
        ) : null}
      </SettingsCard>

      <SectionHeader
        title={t("host.capacity")}
        subtitle={t("hostSpot.capacitySub")}
      />
      <SettingsCard>
        <Row style={{ justifyContent: "space-between" }}>
          <Stepper value={capacity} min={1} max={500} onChange={setCapacity} />
          {capacity !== spot.capacity ? (
            <Button
              title={t("common.save")}
              loading={busy === "capacity"}
              style={{ paddingHorizontal: space.xl }}
              onPress={() => run({ capacity }, "capacity")}
            />
          ) : null}
        </Row>
      </SettingsCard>

      <SectionHeader title={t("hostSpot.offerHeading")} />
      <OfferCard
        saved={spot.offer_text ?? ""}
        value={offer}
        onChange={setOffer}
        busy={busy === "offer"}
        spotName={spot.name}
        spotType={spot.type}
        onSave={async (v) => {
          const r = await run({ offer_text: v }, "offer");
          if (r === "ok" && v === null) setOffer("");
        }}
      />

      {(() => {
        const m = (markets.data ?? []).find((x) => x.code === spot.market_code);
        return m ? (
          <PriceCard
            market={m}
            saved={spot.price_first_block ?? null}
            value={price}
            onChange={setPrice}
            busy={busy === "price"}
            onSave={(p) => run({ price_first_block: p }, "price")}
          />
        ) : null;
      })()}

      <SectionHeader
        title={t("host.photos")}
        subtitle={t("hostSpot.photosSub")}
      />
      <Row style={{ alignItems: "flex-start", gap: space.md }}>
        {[
          [
            "storefront_photo",
            t("host.storefront"),
            spot.storefront_photo ? urls[spot.storefront_photo] : null,
          ] as const,
          [
            "storage_photo",
            t("host.storage"),
            spot.spot_private?.storage_photo
              ? urls[spot.spot_private.storage_photo]
              : null,
          ] as const,
        ].map(([field, label, url]) => (
          <View key={field} style={{ flex: 1, gap: space.sm }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${t("host.takePhoto")}`}
              disabled={busy === field}
              onPress={async () => {
                const p = await takePhoto();
                if (p) run({ [field]: p.b64 }, field);
              }}
              style={({ pressed }) => [
                styles.photoTile,
                !url && styles.photoEmpty,
                pressed && { opacity: 0.7 },
              ]}
            >
              {url ? (
                <>
                  <Image
                    source={{ uri: url }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                  <View style={styles.retake}>
                    <Ionicons name="camera" size={14} color="#fff" />
                    <Text
                      style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}
                    >
                      {t("host.retake")}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.photoPlus}>
                    <Ionicons name="camera" size={20} color={colors.accent} />
                  </View>
                  <Small
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color: colors.accent,
                    }}
                  >
                    {t("host.tapToAdd")}
                  </Small>
                </>
              )}
            </Pressable>
            <Small
              numberOfLines={1}
              style={{
                fontWeight: "600",
                color: colors.text,
                textAlign: "center",
              }}
            >
              {label}
            </Small>
          </View>
        ))}
      </Row>

      <ListGroup style={{ marginTop: space.xxl }}>
        <ListRow
          icon="add-circle-outline"
          title={t("hostStores.addStore")}
          subtitle={t("hostStores.addStoreSub")}
          onPress={() => router.push("/host/onboarding")}
        />
        {/* Only people who also travel get the switch. */}
        {roles.isTraveller ? (
          <ListRow
            icon="airplane-outline"
            title={t("host.switchToTraveller")}
            onPress={() => switchMode(session?.user.id, "traveller")}
          />
        ) : null}
      </ListGroup>

      <ClosureSheet
        conflict={conflict}
        until={handover}
        onUntil={setHandover}
        timezone={spot.timezone}
        now={now}
        onCancel={() => setConflict(null)}
        onConfirm={confirmClosure}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  priceBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  photoTile: {
    height: 130,
    borderRadius: radius.lg,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  photoEmpty: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.accent,
  },
  photoPlus: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  retake: {
    position: "absolute",
    bottom: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
});

/**
 * The host's own price: what a guest pays per bag for the first block. Extra hours and the daily cap
 * scale with it. Kept between half and three times the city standard (the server checks this too).
 */
function PriceCard({
  market: m,
  saved,
  value,
  onChange,
  busy,
  onSave,
}: {
  market: any;
  saved: number | null;
  value: number | null;
  onChange: (p: number | null) => void;
  busy: boolean;
  onSave: (p: number | null) => void;
}) {
  const { t } = useTranslation();
  const std = m.first_block_price as number;
  const step = m.currency === "INR" ? 500 : 10; // ₹5 or 10p
  const min = Math.ceil(std / 2 / step) * step;
  const max = std * 3;
  const p = value ?? std;
  const priced = spotPricing(
    { ...m, tax_rate: Number(m.tax_rate) },
    { price_first_block: p },
  );
  const cur = m.currency as string;
  const changed = (value ?? null) !== (saved ?? null);
  const bump = (d: number) => {
    const next = Math.min(
      max,
      Math.max(min, Math.round((p + d * step) / step) * step),
    );
    onChange(next === std ? null : next);
  };
  return (
    <>
      <SectionHeader title={t("host.priceTitle")} />
      <Card
        style={{
          gap: space.md,
          borderRadius: radius.lg,
          padding: space.lg,
          marginBottom: 0,
        }}
      >
        <Small>{t("host.priceSub")}</Small>
        <Row style={{ justifyContent: "space-between" }}>
          <Pressable
            onPress={() => bump(-1)}
            disabled={p <= min}
            accessibilityRole="button"
            accessibilityLabel="-"
            style={[styles.priceBtn, p <= min && { opacity: 0.35 }]}
          >
            <Ionicons name="remove" size={22} color={colors.text} />
          </Pressable>
          <View style={{ alignItems: "center", flex: 1 }}>
            <Text
              style={{
                fontSize: 34,
                fontWeight: "800",
                color: colors.text,
                letterSpacing: -0.5,
              }}
            >
              {money(p, cur)}
            </Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>
              {t("host.priceFirst", { hours: m.first_block_hours ?? 2 })}
            </Text>
          </View>
          <Pressable
            onPress={() => bump(1)}
            disabled={p >= max}
            accessibilityRole="button"
            accessibilityLabel="+"
            style={[styles.priceBtn, p >= max && { opacity: 0.35 }]}
          >
            <Ionicons name="add" size={22} color={colors.text} />
          </Pressable>
        </Row>
        <Body style={{ textAlign: "center" }}>
          {t("host.priceMore", {
            hour: money(priced.hourly_price, cur),
            day: money(priced.daily_cap, cur),
          })}
        </Body>
        <Small style={{ textAlign: "center" }}>
          {t("host.priceStandard", { price: money(std, cur) })} ·{" "}
          {t("host.priceRange", { min: money(min, cur), max: money(max, cur) })}
        </Small>
        {changed ? (
          <Button
            title={t("common.save")}
            loading={busy}
            onPress={() => onSave(value)}
          />
        ) : null}
        {value != null ? (
          <Button
            title={t("host.priceReset")}
            variant="ghost"
            onPress={() => onChange(null)}
          />
        ) : null}
      </Card>
    </>
  );
}
