// Opening hours: quick preset chips (24/7, 9–9, 10–10, Custom) and, for Custom, a per-day list with a
// day toggle and tappable open / close time pills. A closing time earlier than the opening time means
// "closes after midnight"; 24:00 means "open until midnight". Output shape is unchanged (HoursValue).
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

import { colors, radius, space } from "@/lib/theme";
import TimePicker from "./TimePicker";
import { Small, Toggle } from "./ui";

export interface HoursValue {
  is24h: boolean;
  hours: { weekday: number; opens: string; closes: string }[];
}

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const daily = (o: string, c: string) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: o, closes: c }));

export const PRESETS: Record<string, HoursValue> = {
  "24/7": { is24h: true, hours: daily("00:00", "24:00") },
  "9-21": { is24h: false, hours: daily("09:00", "21:00") },
  "10-22": { is24h: false, hours: daily("10:00", "22:00") },
};

function detect(v: HoursValue): string {
  if (v.is24h) return "24/7";
  for (const [k, p] of Object.entries(PRESETS)) {
    if (
      !p.is24h &&
      v.hours.length === 7 &&
      v.hours.every(
        (h) =>
          h.opens.slice(0, 5) === p.hours[0].opens &&
          h.closes.slice(0, 5) === p.hours[0].closes,
      )
    )
      return k;
  }
  return "custom";
}

function toDate(hhmm: string) {
  const d = new Date();
  const [h, m] = hhmm.split(":").map(Number);
  d.setHours(h % 24, m, 0, 0);
  return d;
}

const hhmm = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export default function HoursEditor({
  value,
  onChange,
}: {
  value: HoursValue;
  onChange: (v: HoursValue) => void;
}) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState(detect(value));
  const [pick, setPick] = useState<{
    day: number;
    field: "opens" | "closes";
  } | null>(null);
  const dayName = (w: number) =>
    new Intl.DateTimeFormat(i18n.language, { weekday: "short" }).format(
      new Date(2026, 11, 6 + w),
    );
  const dayLong = (w: number) =>
    new Intl.DateTimeFormat(i18n.language, { weekday: "long" }).format(
      new Date(2026, 11, 6 + w),
    );
  const fmt = (s: string) =>
    s.slice(0, 5) === "24:00"
      ? t("hostSpot.midnight")
      : new Intl.DateTimeFormat(i18n.language, {
          hour: "numeric",
          minute: "2-digit",
        }).format(toDate(s));

  function setDay(
    day: number,
    patch: Partial<{ opens: string; closes: string }> | null,
  ) {
    const rest = value.hours.filter((h) => h.weekday !== day);
    if (patch === null) return onChange({ is24h: false, hours: rest });
    const cur = value.hours.find((h) => h.weekday === day) ?? {
      weekday: day,
      opens: "09:00",
      closes: "21:00",
    };
    onChange({ is24h: false, hours: [...rest, { ...cur, ...patch }] });
  }

  const presets: [string, string][] = [
    ["24/7", "24/7"],
    ["9-21", "9–9"],
    ["10-22", "10–10"],
    ["custom", t("host.custom")],
  ];
  function choose(k: string) {
    setMode(k);
    if (k === "custom") {
      if (value.is24h) onChange(PRESETS["9-21"]);
    } else onChange(PRESETS[k]);
  }

  const monday = value.hours.find((h) => h.weekday === 1);
  const picked = pick
    ? value.hours.find((x) => x.weekday === pick.day)?.[pick.field]
    : undefined;

  return (
    <View style={{ gap: space.md }}>
      <View style={styles.presets}>
        {presets.map(([k, label]) => {
          const on = mode === k;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => choose(k)}
              style={[styles.preset, on && styles.presetOn]}
            >
              <Text
                style={[styles.presetText, on && { color: colors.onAccent }]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {mode === "custom" ? (
        <>
          <View style={styles.list}>
            {DAYS.map((d, i) => {
              const h = value.hours.find((x) => x.weekday === d);
              return (
                <View
                  key={d}
                  style={[styles.dayRow, i > 0 && styles.dayDivider]}
                >
                  <Toggle
                    value={!!h}
                    onValueChange={(on) => setDay(d, on ? {} : null)}
                    label={dayLong(d)}
                  />
                  <Text style={[styles.dayName, !h && { color: colors.faint }]}>
                    {dayName(d)}
                  </Text>
                  {h ? (
                    <View style={styles.times}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${dayLong(d)} ${t("hostSpot.opens")}`}
                        onPress={() => setPick({ day: d, field: "opens" })}
                        style={styles.pill}
                      >
                        <Text style={styles.pillText}>{fmt(h.opens)}</Text>
                      </Pressable>
                      <Text style={{ color: colors.faint }}>–</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${dayLong(d)} ${t("hostSpot.closes")}`}
                        onPress={() => setPick({ day: d, field: "closes" })}
                        style={styles.pill}
                      >
                        <Text style={styles.pillText}>{fmt(h.closes)}</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text style={styles.closedLabel}>{t("host.closed")}</Text>
                  )}
                </View>
              );
            })}
          </View>
          {monday ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                onChange({
                  is24h: false,
                  hours: daily(monday.opens, monday.closes),
                })
              }
              style={({ pressed }) => [
                styles.copy,
                pressed && { opacity: 0.6 },
              ]}
            >
              <Ionicons name="copy-outline" size={16} color={colors.accent} />
              <Text
                style={{
                  color: colors.accent,
                  fontWeight: "700",
                  fontSize: 14,
                }}
              >
                {t("hostSpot.copyMonday")}
              </Text>
            </Pressable>
          ) : null}
          <Small>{t("hostSpot.midnightHint")}</Small>
        </>
      ) : null}
      {pick ? (
        <TimePicker
          visible
          value={toDate(picked ?? "09:00")}
          onClose={() => setPick(null)}
          onPick={(d) => {
            const s = hhmm(d);
            setDay(pick.day, {
              [pick.field]:
                pick.field === "closes" && s === "00:00" ? "24:00" : s,
            });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  presets: { flexDirection: "row", gap: space.sm },
  preset: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  presetOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  presetText: { fontSize: 14, fontWeight: "700", color: colors.text },
  list: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.bg,
  },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 58,
  },
  dayDivider: {
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: colors.border,
  },
  dayName: { width: 40, fontSize: 15, fontWeight: "700", color: colors.text },
  times: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
  },
  pill: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.accent,
    fontVariant: ["tabular-nums"],
  },
  closedLabel: {
    flex: 1,
    textAlign: "right",
    fontSize: 14,
    color: colors.faint,
    fontWeight: "600",
    paddingRight: space.sm,
  },
  copy: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
});
