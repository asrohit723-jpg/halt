// Custody timeline: a vertical line with a coloured icon per event, time on the right, grouped by day.
// The last step is highlighted. Props are unchanged so every screen that shows a booking's history keeps working.
import { StyleSheet, View } from "react-native";
import { Text } from "@/lib/text";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

import i18n from "@/i18n";
import { time } from "@/lib/format";
import { colors, radius, space, toneColors, type Tone } from "@/lib/theme";
import { useNow } from "@/lib/useNow";

const HIDDEN = new Set([
  "pickup_code_wrong",
  "late_reminder",
  "host_reminder",
  "reviewed",
  "demo_time_shift",
  "flag_cleared",
  "handover_set",
]);

type IconName = keyof typeof Ionicons.glyphMap;
type Ev = { id: string; type: string; detail: any; created_at: string };

/** Icon and colour per kind of event. `brand` is the maroon used for the bags themselves. */
const LOOK: Record<string, { icon: IconName; tone: Tone | "brand" }> = {
  booked: { icon: "calendar-outline", tone: "info" },
  paid: { icon: "card-outline", tone: "neutral" },
  accepted: { icon: "checkmark-circle-outline", tone: "success" },
  rejected: { icon: "close-circle-outline", tone: "danger" },
  moved: { icon: "swap-horizontal-outline", tone: "info" },
  bag_linked: { icon: "briefcase-outline", tone: "brand" },
  checkin_complete: { icon: "log-in-outline", tone: "success" },
  pickup_code_issued: { icon: "keypad-outline", tone: "info" },
  pickup_verified: { icon: "shield-checkmark-outline", tone: "info" },
  bag_released: { icon: "hand-left-outline", tone: "success" },
  released: { icon: "checkmark-done-outline", tone: "success" },
  manual_release: { icon: "id-card-outline", tone: "warning" },
  payment_captured: { icon: "cash-outline", tone: "success" },
  payment_failed: { icon: "alert-circle-outline", tone: "danger" },
  running_late: { icon: "time-outline", tone: "warning" },
  host_wait: { icon: "chatbubble-ellipses-outline", tone: "info" },
  extended: { icon: "add-circle-outline", tone: "info" },
  cancelled: { icon: "ban-outline", tone: "neutral" },
  expired: { icon: "hourglass-outline", tone: "neutral" },
  flagged: { icon: "flag-outline", tone: "warning" },
  reported: { icon: "warning-outline", tone: "danger" },
  bag_count_changed: { icon: "layers-outline", tone: "info" },
  overstay: { icon: "alarm-outline", tone: "danger" },
  team_billed: { icon: "business-outline", tone: "neutral" },
  team_unbilled: { icon: "business-outline", tone: "neutral" },
  coins_refunded: { icon: "wallet-outline", tone: "success" },
};

function colorsFor(tone: Tone | "brand") {
  return tone === "brand"
    ? { fg: colors.accent, bg: colors.accentSoft }
    : toneColors(tone);
}

function dayKey(iso: string, tz?: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function dayLabel(iso: string, tz?: string) {
  try {
    return new Intl.DateTimeFormat(i18n.language, {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export default function Timeline({
  events,
  tz,
}: {
  events: Ev[];
  tz?: string;
}) {
  const { t } = useTranslation();
  const now = useNow(60_000);
  const shown = events.filter((e) => !HIDDEN.has(e.type));
  const today = dayKey(new Date(now).toISOString(), tz);

  const groups: {
    key: string;
    label: string;
    items: { e: Ev; last: boolean }[];
  }[] = [];
  shown.forEach((e, i) => {
    const key = dayKey(e.created_at, tz);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = {
        key,
        label:
          key === today ? t("reviewUi.tlToday") : dayLabel(e.created_at, tz),
        items: [],
      };
      groups.push(g);
    }
    g.items.push({ e, last: i === shown.length - 1 });
  });

  return (
    <View style={{ gap: space.md }}>
      {groups.map((g) => (
        <View key={g.key}>
          <Text style={styles.day}>{g.label}</Text>
          {g.items.map(({ e, last }, i) => (
            <Step
              key={e.id}
              e={e}
              tz={tz}
              latest={last}
              showLine={i < g.items.length - 1}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function Step({
  e,
  tz,
  latest,
  showLine,
}: {
  e: Ev;
  tz?: string;
  latest: boolean;
  showLine: boolean;
}) {
  const { t } = useTranslation();
  const look = LOOK[e.type] ?? {
    icon: "ellipse-outline" as IconName,
    tone: "neutral" as Tone,
  };
  const c = colorsFor(look.tone);
  const d = e.detail ?? {};

  const title = t(
    e.type === "paid" && d.coins
      ? "timeline.paidCoins"
      : e.type === "paid" && d.team
        ? "timeline.paidTeam"
        : `timeline.${e.type}`,
    { defaultValue: e.type },
  );
  // Subtle detail line and small pills (bag number, tag code) under the title.
  let sub = "";
  const pills: string[] = [];
  if (e.type === "bag_linked") {
    if (d.position != null) pills.push(t("reviewUi.tlBag", { n: d.position }));
    if (d.tag) pills.push(t("reviewUi.tlTag", { tag: d.tag }));
    sub = d.description ?? "";
  }
  if (e.type === "bag_released") {
    if (d.tag) pills.push(t("reviewUi.tlTag", { tag: d.tag }));
    sub = d.ai?.note ?? "";
  }
  if (e.type === "paid" && d.coins) sub = t("wallet.coins", { count: d.coins });
  if (e.type === "paid" && d.team) sub = d.team;
  if (e.type === "team_billed")
    sub = t("teams.hoursShort", { h: d.bag_hours ?? 0 });
  if (e.type === "coins_refunded")
    sub = t("wallet.coins", { count: d.coins ?? 0 });
  if (e.type === "host_wait")
    sub =
      d.reply === "wait"
        ? t("booking.hostWaits", { time: time(d.until, tz) })
        : t("booking.hostCantWait");

  return (
    <View style={{ flexDirection: "row", gap: space.md }}>
      <View style={{ alignItems: "center", width: 32 }}>
        <View
          style={[
            styles.dot,
            { backgroundColor: latest ? colors.accent : c.bg },
            latest && {
              borderWidth: 3,
              borderColor: colors.accentSoft,
              width: 36,
              height: 36,
              borderRadius: 18,
              marginHorizontal: -2,
            },
          ]}
        >
          <Ionicons
            name={look.icon}
            size={latest ? 18 : 16}
            color={latest ? colors.onAccent : c.fg}
          />
        </View>
        {showLine ? <View style={styles.line} /> : null}
      </View>
      <View
        style={{
          flex: 1,
          paddingBottom: showLine ? space.lg : 0,
          paddingTop: 4,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: space.sm,
          }}
        >
          <Text
            style={{
              flex: 1,
              fontSize: 15,
              lineHeight: 20,
              fontWeight: latest ? "800" : "600",
              color: colors.text,
            }}
          >
            {title}
          </Text>
          <Text
            style={{
              fontSize: 13,
              color: latest ? colors.accent : colors.muted,
              fontWeight: latest ? "700" : "500",
              fontVariant: ["tabular-nums"],
            }}
          >
            {time(e.created_at, tz)}
          </Text>
        </View>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        {pills.length ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 6,
              marginTop: 6,
            }}
          >
            {pills.map((p) => (
              <View key={p} style={[styles.pill, { backgroundColor: c.bg }]}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: c.fg }}>
                  {p}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {latest ? (
          <View
            style={[
              styles.pill,
              {
                backgroundColor: colors.accentSoft,
                alignSelf: "flex-start",
                marginTop: 6,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "800",
                color: colors.accent,
                letterSpacing: 0.4,
                textTransform: "uppercase",
              }}
            >
              {t("reviewUi.tlLatest")}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  day: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: space.md,
  },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  line: {
    width: 2,
    flex: 1,
    minHeight: 16,
    backgroundColor: colors.border,
    marginTop: 4,
    marginBottom: 4,
    borderRadius: 1,
  },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 2 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
});
