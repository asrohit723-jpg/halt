import { useEffect, useMemo, useRef, useState } from "react";
import { Linking as RNLinking, Text, View } from "react-native";
import * as Location from "expo-location";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import QRCode from "react-native-qrcode-svg";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Timeline from "@/components/Timeline";
import TimePicker from "@/components/TimePicker";
import {
  Banner,
  Button,
  ErrorState,
  Field,
  IconButton,
  KV,
  ListGroup,
  ListRow,
  ProgressLine,
  Row,
  Screen,
  Section,
  SkeletonList,
  Small,
  SpotPhoto,
  StatusChip,
} from "@/components/ui";
import { callFn, newRequestId } from "@/lib/api";
import { confirmAsync } from "@/lib/confirm";
import { cityOfTz, dateTime, money, time } from "@/lib/format";
import { schedulePickupReminders } from "@/lib/notifications";
import { useOfflineQr } from "@/lib/offline";
import { useBooking, useBookingExtras, useMarkets } from "@/lib/queries";
import { getPickupCode, savePickupCode } from "@/lib/secure";
import { DEMO_MODE } from "@/lib/supabase";
import { colors, radius, shadow, space, type } from "@/lib/theme";
import { useNow } from "@/lib/useNow";
import { fallbackTravelMin } from "@shared/geo.ts";
import { priceForBag, taxPortion } from "@shared/pricing.ts";

const BEFORE = ["reserved", "confirmed"];
const STORED = ["checked_in", "partially_released", "overstay"];
const DONE = ["released", "payment_failed"];

export default function BookingScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const q = useBooking(id);
  const b = q.data;
  const extras = useBookingExtras(id, !!b);
  const markets = useMarkets();
  const market = markets.data?.find((m) => m.code === b?.market_code);
  const qr = useOfflineQr(id, !!b && [...BEFORE, ...STORED].includes(b.status));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [teamNote, setTeamNote] = useState<string | null>(null); // a company-billed extension the team can't cover
  const [note, setNote] = useState<string | null>(null);
  const [extendOpen, setExtendOpen] = useState(false);
  const [collectorOpen, setCollectorOpen] = useState(false);
  const [collector, setCollector] = useState("");
  const now = useNow();
  const rid = useRef<Record<string, string>>({});
  const reqId = (k: string) => (rid.current[k] ??= newRequestId());
  const tz = b?.spots.timezone;

  // Poll once more on return from Checkout in case the webhook is slow.
  useEffect(() => {
    if (from !== "checkout" || !b || b.status !== "pending_payment") return;
    const h = setInterval(() => q.refetch(), 3000);
    const stop = setTimeout(() => clearInterval(h), 60_000);
    return () => {
      clearInterval(h);
      clearTimeout(stop);
    };
  }, [from, b?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // After check-in: fetch the pickup code once and keep it in secure storage; schedule reminders.
  useEffect(() => {
    if (!b || !STORED.includes(b.status)) return;
    (async () => {
      const existing = await getPickupCode(b.id);
      if (!existing) {
        try {
          const r = await callFn<{ code: string }>(
            "issue_pickup_code",
            { booking_id: b.id },
            { mutating: false },
          );
          await savePickupCode(b.id, r.code);
        } catch {
          /* retried on next open */
        }
      }
      let travel = 0;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted) {
          const pos = await Location.getLastKnownPositionAsync();
          if (pos)
            travel = fallbackTravelMin(
              { lat: pos.coords.latitude, lng: pos.coords.longitude },
              { lat: b.spots.lat_approx, lng: b.spots.lng_approx },
            );
        }
      } catch {
        /* no location */
      }
      schedulePickupReminders(
        b.id,
        Date.parse(b.collect_by) - travel * 60_000,
        tz,
      );
    })();
  }, [b?.id, b?.status, b?.collect_by]); // eslint-disable-line react-hooks/exhaustive-deps

  const running = useMemo(() => {
    if (!b || !market) return null;
    return b.bags.reduce(
      (a, g) =>
        a +
        (g.amount ??
          priceForBag(
            { ...market, tax_rate: Number(market.tax_rate) },
            (g.released_at ? Date.parse(g.released_at) : now) -
              Date.parse(g.checked_in_at),
          )),
      0,
    );
  }, [b, market, now]);

  async function act(
    name: string,
    body: Record<string, unknown>,
    done?: (r: any) => void,
  ) {
    setBusy(name);
    setErr(null);
    setTeamNote(null);
    try {
      const r = await callFn(name, body, {
        requestId: reqId(`${name}:${JSON.stringify(body)}`),
      });
      done?.(r);
      await Promise.all([q.refetch(), extras.refetch()]);
      qc.invalidateQueries({ queryKey: ["bookings"] });
    } catch (e: any) {
      // Team bookings are never switched to card silently: explain and leave the booking as it is.
      if (
        name === "extend_booking" &&
        (e?.code === "team_cap" || e?.code === "team_not_active")
      )
        setTeamNote(e.message ?? "");
      else setErr(e);
      delete rid.current[`${name}:${JSON.stringify(body)}`];
    } finally {
      setBusy(null);
    }
  }

  const back = (
    <IconButton
      icon="chevron-back"
      label={t("common.back")}
      onPress={() =>
        router.canGoBack()
          ? router.back()
          : router.replace("/(traveller)/bookings")
      }
      style={{
        position: "absolute",
        top: insets.top + space.sm,
        left: space.lg,
      }}
    />
  );

  if (q.isLoading)
    return (
      <Screen edges={["top"]}>
        <SkeletonList count={3} />
      </Screen>
    );
  if (q.error || !b)
    return (
      <Screen edges={["top"]}>
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );

  const addr = extras.data?.address;
  const plan = extras.data?.plan;
  const suggestion = plan?.suggestion;
  const capturedEv = extras.data?.events.find(
    (e) => e.type === "payment_captured",
  );
  // Halt for Teams: the company's name is recorded on the 'paid' / 'team_billed' events.
  const teamName = b?.billed_to_team_id
    ? ((extras.data?.events.find((e) => e.detail?.team)?.detail?.team as
        string | undefined) ?? "")
    : null;
  const closesAt = b.closes_at_snapshot
    ? Date.parse(b.closes_at_snapshot)
    : null;
  const closedNow =
    STORED.includes(b.status) &&
    closesAt != null &&
    closesAt < now &&
    !b.spots.is_24h;
  const reviewed = extras.data?.events.some((e) => e.type === "reviewed");
  const canReport =
    DONE.includes(b.status) &&
    b.released_at &&
    now - Date.parse(b.released_at) < 24 * 3_600_000;

  async function runningLate() {
    let etaMin = 30;
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = await Location.getLastKnownPositionAsync();
        if (pos)
          etaMin =
            fallbackTravelMin(
              { lat: pos.coords.latitude, lng: pos.coords.longitude },
              { lat: b!.spots.lat_approx, lng: b!.spots.lng_approx },
            ) + 10;
      }
    } catch {
      /* default */
    }
    const base = BEFORE.includes(b!.status)
      ? Math.max(Date.now(), Date.parse(b!.drop_at))
      : Math.max(Date.now(), Date.parse(b!.collect_by));
    const eta = new Date(
      Math.max(Date.now() + etaMin * 60_000, base + 15 * 60_000),
    ).toISOString();
    act("running_late", { booking_id: b!.id, eta }, (r) =>
      setNote(t("booking.lateSent", { time: time(r?.eta ?? eta, tz) })),
    );
  }

  const footer = STORED.includes(b.status) ? (
    <Button
      title={t("booking.showPickup")}
      onPress={() => router.push(`/pickup/${b.id}`)}
      testID="show-pickup"
      icon="key-outline"
    />
  ) : undefined;

  return (
    <Screen edges={[]} padded={false} footer={footer} bleed={insets.top + 150}>
      <Stack.Screen options={{ headerShown: false }} />
      <View>
        <SpotPhoto
          spotType={b.spots.type}
          height={insets.top + 150}
          rounded={false}
          style={{ paddingTop: insets.top }}
        />
        {back}
      </View>

      <View style={{ paddingHorizontal: space.xl, paddingTop: space.xl }}>
        <StatusChip status={b.status} flagged={b.flagged} />
        <Text style={[type.title, { marginTop: space.md, marginBottom: 4 }]}>
          {b.spots.name}
        </Text>
        <Small>
          {t("common.bags", { count: b.bag_count })} · {t("booking.code")}{" "}
          {b.booking_code}
        </Small>

        {b.status === "pending_payment" ? (
          <ProgressLine text={t("booking.returnPolling")} />
        ) : null}
        {note ? <Banner text={note} tone="success" /> : null}
        {err ? <ErrorState error={err} /> : null}
        {teamNote != null ? (
          <Banner
            tone="warning"
            icon="briefcase-outline"
            text={`${teamNote} ${t("teams.extendCardOnly")}`.trim()}
          />
        ) : null}
        {b.host_wait_reply === "wait" && b.host_wait_until ? (
          <Banner
            tone="success"
            text={t("booking.hostWaits", { time: time(b.host_wait_until, tz) })}
          />
        ) : null}
        {b.host_wait_reply === "cant_wait" ? (
          <Banner tone="danger" text={t("booking.hostCantWait")} />
        ) : null}
        {b.status === "reserved" && b.host_response === "none" ? (
          <Banner
            tone="warning"
            icon="hourglass-outline"
            text={t("booking.notConfirmed")}
          />
        ) : null}
        {closedNow ? (
          <Banner
            tone="warning"
            icon="moon-outline"
            text={t("booking.overnight")}
          />
        ) : null}

        {/* Host rejected or closed: the AI re-plans and offers one card with one button. */}
        {b.status === "rejected" && suggestion ? (
          <View
            style={[
              {
                marginTop: space.lg,
                borderRadius: radius.lg,
                padding: space.xl,
                gap: space.sm,
                backgroundColor: colors.bg,
              },
              shadow,
            ]}
          >
            <Text style={type.h3}>
              {t("booking.moveTitle", { spot: b.spots.name })}
            </Text>
            <Text style={type.body}>
              {suggestion.explanation ??
                `${suggestion.name} · ${suggestion.is_24h ? t("results.open247") : t("results.openUntil", { time: time(suggestion.closes_at, tz) })}`}
            </Text>
            <Small>
              {suggestion.name} · {t("home.collectBy")}{" "}
              {time(suggestion.collect_by, tz)}
            </Small>
            <Button
              title={t("booking.moveHere")}
              loading={busy === "move_booking"}
              onPress={() =>
                act(
                  "move_booking",
                  { booking_id: b.id, spot_id: suggestion.spot_id },
                  () => setNote(t("booking.moved")),
                )
              }
            />
          </View>
        ) : null}
        {b.status === "rejected" && !suggestion ? (
          <Button
            title={t("booking.replanTrip")}
            variant="secondary"
            style={{ marginTop: space.lg }}
            loading={busy === "replan"}
            onPress={() =>
              act("replan", { booking_id: b.id, reason: "rejected" })
            }
          />
        ) : null}

        {b.pending_bag_count && b.pending_bag_count > b.bag_count ? (
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Banner
              tone="warning"
              text={t("booking.approveMore", { count: b.pending_bag_count })}
            />
            <Button
              title={t("booking.approve")}
              onPress={() =>
                act("approve_bag_change", { booking_id: b.id, approve: true })
              }
              loading={busy === "approve_bag_change"}
            />
          </View>
        ) : null}

        {/* Booking QR + booking code (offline). */}
        {BEFORE.includes(b.status) && qr ? (
          <Section title={t("booking.yourQr")}>
            <View
              style={[
                {
                  alignItems: "center",
                  borderRadius: radius.lg,
                  padding: space.xl,
                  gap: space.md,
                  backgroundColor: colors.bg,
                },
                shadow,
              ]}
            >
              <QRCode value={qr.qr} size={200} />
              <Text
                style={{
                  fontSize: 30,
                  fontWeight: "800",
                  letterSpacing: 6,
                  color: colors.text,
                }}
              >
                {b.booking_code}
              </Text>
              <Small style={{ textAlign: "center" }}>
                {t("booking.screenshot")}
              </Small>
            </View>
          </Section>
        ) : null}

        {[...BEFORE, ...STORED].includes(b.status) ? (
          <Section title={t("booking.details")}>
            <KV k={t("reserve.dropOff")} v={dateTime(b.drop_at, tz)} />
            <KV
              k={t("home.collectBy")}
              v={t("common.localTime", {
                time: time(b.collect_by, tz),
                city: cityOfTz(tz),
              })}
            />
            {closesAt && !b.spots.is_24h ? (
              <KV k={t("booking.closesLabel")} v={time(closesAt, tz)} />
            ) : null}
            {STORED.includes(b.status) && running != null ? (
              <KV
                k={t("booking.runningLabel")}
                v={money(running, b.currency)}
                strong
              />
            ) : null}
            {addr ? (
              <ListGroup style={{ marginTop: space.lg }}>
                <ListRow
                  icon="location-outline"
                  title={addr.address}
                  subtitle={b.spots.landmark ?? undefined}
                  onPress={() =>
                    RNLinking.openURL(
                      `https://www.google.com/maps/dir/?api=1&destination=${addr.lat},${addr.lng}`,
                    )
                  }
                />
                <ListRow
                  icon="call-outline"
                  title={t("common.call")}
                  subtitle={addr.phone}
                  onPress={() => RNLinking.openURL(`tel:${addr.phone}`)}
                />
              </ListGroup>
            ) : null}
          </Section>
        ) : null}

        {/* Bags stored, live as the host tags each one. */}
        {b.bags.length ? (
          <Section title={t("booking.yourBags")}>
            <ListGroup style={{ marginTop: 0 }}>
              {[...b.bags]
                .sort((x, y) => x.position - y.position)
                .map((g) => (
                  <ListRow
                    key={g.id}
                    icon={
                      g.released_at ? "checkmark-circle" : "briefcase-outline"
                    }
                    title={
                      g.description ?? t("booking.bagN", { n: g.position })
                    }
                    subtitle={`${g.tag_code}${g.released_at ? ` · ${t("status.released")}` : ""}`}
                    right={<View />}
                  />
                ))}
            </ListGroup>
          </Section>
        ) : null}

        {STORED.includes(b.status) || BEFORE.includes(b.status) ? (
          <Section title={t("booking.manage")}>
            <ListGroup style={{ marginTop: 0 }}>
              <ListRow
                icon="walk-outline"
                title={t("booking.late")}
                subtitle={t("booking.lateSub")}
                onPress={runningLate}
              />
              {STORED.includes(b.status) ? (
                <ListRow
                  icon="time-outline"
                  title={t("booking.extend")}
                  subtitle={t("booking.extendSub")}
                  onPress={() => setExtendOpen(true)}
                />
              ) : null}
              {STORED.includes(b.status) ? (
                b.collector_name ? (
                  <ListRow
                    icon="people-outline"
                    title={t("host.collectorIs", { name: b.collector_name })}
                  />
                ) : (
                  <ListRow
                    icon="people-outline"
                    title={t("booking.collector")}
                    subtitle={t("booking.collectorSub")}
                    onPress={() => setCollectorOpen(!collectorOpen)}
                  />
                )
              ) : null}
              {BEFORE.includes(b.status) ? (
                <ListRow
                  icon="close-circle-outline"
                  danger
                  title={t("booking.cancel")}
                  subtitle={t("booking.cancelSub")}
                  onPress={async () =>
                    (await confirmAsync(t("booking.cancelConfirm"))) &&
                    act("cancel_booking", { booking_id: b.id })
                  }
                />
              ) : null}
              {DEMO_MODE && STORED.includes(b.status) ? (
                <ListRow
                  icon="flask-outline"
                  title={t("demo.shift")}
                  onPress={() =>
                    act("demo_shift_time", { booking_id: b.id, hours: 6 })
                  }
                />
              ) : null}
            </ListGroup>
            {collectorOpen ? (
              <Row style={{ marginTop: space.md, alignItems: "flex-start" }}>
                <View style={{ flex: 1 }}>
                  <Field
                    value={collector}
                    onChangeText={setCollector}
                    placeholder={t("booking.collectorName")}
                  />
                </View>
                <Button
                  title={t("common.save")}
                  variant="dark"
                  onPress={() =>
                    collector.trim() &&
                    act(
                      "set_collector",
                      { booking_id: b.id, name: collector.trim() },
                      () => setCollectorOpen(false),
                    )
                  }
                />
              </Row>
            ) : null}
          </Section>
        ) : null}

        {/* Receipt */}
        {DONE.includes(b.status) && b.final_amount != null ? (
          <Section title={t("booking.receipt")}>
            {teamName != null ? (
              <>
                <Text style={[type.h3, { marginBottom: space.md }]}>
                  {t("teams.receiptBilled", { name: teamName })}
                </Text>
                {b.team_bag_hours != null ? (
                  <KV
                    k={t("teams.receiptHours")}
                    v={t("teams.hoursShort", { h: Number(b.team_bag_hours) })}
                  />
                ) : null}
                {b.flag_reason === "team_canceled" ? (
                  <Banner
                    tone="warning"
                    icon="briefcase-outline"
                    text={t("teams.unbilled")}
                  />
                ) : (b.bags ?? []).some(
                    (g) => g.released_at && !g.meter_sent_at,
                  ) ? (
                  <Banner
                    tone="info"
                    icon="time-outline"
                    text={t("teams.billingPending")}
                  />
                ) : null}
              </>
            ) : (
              <Text style={[type.h3, { marginBottom: space.md }]}>
                {t("booking.released", {
                  paid: money(b.final_amount, b.currency),
                  hold: money(b.hold_amount, b.currency),
                })}
              </Text>
            )}
            {b.credits_used > 0 ? (
              <>
                <KV
                  k={
                    b.coins_used
                      ? t("wallet.coinsLine", { count: b.coins_used })
                      : t("booking.creditsLine")
                  }
                  v={money(b.credits_used, b.currency)}
                />
                <KV
                  k={t("booking.cardLine")}
                  v={money(
                    Math.max(0, b.final_amount - b.credits_used),
                    b.currency,
                  )}
                />
              </>
            ) : null}
            {market ? (
              <KV
                k={t("reserve.taxLine", {
                  rate: Math.round(Number(market.tax_rate) * 100),
                })}
                v={money(
                  taxPortion(b.final_amount, Number(market.tax_rate)),
                  b.currency,
                )}
              />
            ) : null}
            <KV
              k={t("reserve.estimateTotal")}
              v={money(b.final_amount, b.currency)}
              strong
            />
            {capturedEv?.detail?.raised_to_minimum ? (
              <Small>{t("booking.minCharge")}</Small>
            ) : null}
            {b.coins_earned ? (
              <Banner
                tone="success"
                icon="gift-outline"
                text={t("wallet.earned", { count: b.coins_earned })}
              />
            ) : null}
            {b.status === "payment_failed" ? (
              <Banner tone="danger" text={t("booking.paymentFailed")} />
            ) : null}
            <View style={{ gap: space.sm, marginTop: space.lg }}>
              {!reviewed ? (
                <Button
                  title={t("booking.review")}
                  onPress={() => router.push(`/review/${b.id}`)}
                  icon="star-outline"
                />
              ) : null}
              {canReport ? (
                <Button
                  title={t("booking.report")}
                  variant="secondary"
                  onPress={() => router.push(`/report/${b.id}`)}
                />
              ) : null}
            </View>
          </Section>
        ) : null}

        <Section title={t("booking.timeline")}>
          {extras.data ? (
            <Timeline events={extras.data.events} tz={tz} />
          ) : (
            <SkeletonList count={2} height={40} />
          )}
        </Section>
      </View>

      <TimePicker
        visible={extendOpen}
        value={new Date(Date.parse(b.collect_by) + 3_600_000)}
        min={new Date(b.collect_by)}
        onClose={() => setExtendOpen(false)}
        onPick={(d) =>
          act(
            "extend_booking",
            { booking_id: b.id, collect_by: d.toISOString() },
            (r) =>
              setNote(
                t("booking.extendDone", { time: time(r?.collect_by ?? d, tz) }),
              ),
          )
        }
      />
    </Screen>
  );
}
