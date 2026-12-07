// Scan tab: a full-width camera for the guest's QR code, or type the 6-letter booking code. The lookup shows the
// booking as a card; its one big button goes to check-in (new guest) or release (bags already stored).
import { useCallback, useRef, useState, type ComponentRef } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "@/lib/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import PreviewBanner from "@/components/PreviewBanner";
import ScanCamera from "@/components/ScanCamera";
import StoreSwitcher from "@/components/StoreSwitcher";
import { Banner, Button, KeyboardRoom, LinkText, ProgressLine, Small } from "@/components/ui";
import { ApiError, callFn } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useHostSpots } from "@/lib/queries";
import { useApp } from "@/lib/store";
import { colors, radius, shadow, space, type } from "@/lib/theme";

type Found = {
  id: string;
  spot_id?: string;
  first_name?: string | null;
  bag_count?: number;
  drop_at?: string | null;
  collect_by?: string | null;
  timezone?: string;
  spot_name?: string;
};
type Result = {
  mode: "checkin" | "release";
  booking: Found;
  ref: { qr?: string; code?: string };
};

const MONO = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});
const clean = (v: string) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);

export default function Scan() {
  const { t } = useTranslation();
  const spots = useHostSpots().data ?? [];
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useFocusEffect(
    useCallback(() => {
      setActive(true);
      setResult(null);
      setCode('');
      setErr(null);
      return () => setActive(false);
    }, []),
  );

  // A scan finds the booking in any of the host's stores; the app then follows it to that store.
  const follow = (b: { spot_id?: string }) =>
    b.spot_id && useApp.getState().setHostSpotId(b.spot_id);

  async function lookup(ref: { qr?: string; code?: string }) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await callFn<{ booking: Found }>(
        "checkin_scan",
        { ...ref, purpose: "checkin" },
        { mutating: false },
      );
      follow(r.booking);
      setResult({ mode: "checkin", booking: r.booking, ref });
    } catch (e) {
      if (e instanceof ApiError && e.code === "already_checked_in") {
        try {
          const r = await callFn<{ booking: Found }>(
            "checkin_scan",
            { ...ref, purpose: "release" },
            { mutating: false },
          );
          follow(r.booking);
          setResult({ mode: "release", booking: r.booking, ref });
        } catch (e2: any) {
          setErr(e2.message);
        }
      } else setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function proceed(r: Result) {
    router.push({
      pathname:
        r.mode === "checkin" ? "/host/checkin/[id]" : "/host/release/[id]",
      params: { id: r.booking.id, ...r.ref },
    });
  }

  const b = result?.booking;
  const chars = code.padEnd(6, " ").split("");

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.bg }}
      edges={["top"]}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          { paddingBottom: space.xxxl * 2 },
          // Website: a centred column instead of edge-to-edge (there's no camera view on the web).
          Platform.OS === "web" && { width: "100%", maxWidth: 720, alignSelf: "center", paddingTop: space.xl },
        ]}
      >
        <View style={{ paddingHorizontal: space.xl }}>
          <PreviewBanner />
          <StoreSwitcher />
        </View>

        {Platform.OS === "web" ? (
          <Small style={{ marginHorizontal: space.xl, marginBottom: space.md }}>
            {t("scan.webNote")}
          </Small>
        ) : active ? (
          <ScanCamera
            paused={busy || !!result}
            onScan={(qr) => lookup({ qr })}
          />
        ) : (
          <View
            style={{
              height: 400,
              backgroundColor: "#111",
              borderBottomLeftRadius: radius.xl,
              borderBottomRightRadius: radius.xl,
            }}
          />
        )}

        <View
          style={{
            padding: space.xl,
            gap: space.lg,
            width: "100%",
            maxWidth: 560,
            alignSelf: "center",
          }}
        >
          {busy ? <ProgressLine text={t("hostMoney.looking")} /> : null}
          {err ? <Banner tone="danger" text={err} /> : null}

          {b && result ? (
            <View
              style={[
                {
                  backgroundColor: colors.bg,
                  borderRadius: radius.xl,
                  borderWidth: 1,
                  borderColor: colors.border,
                  padding: space.xl,
                  gap: space.md,
                },
                shadow,
              ]}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.md,
                }}
              >
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    backgroundColor: colors.accentSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      color: colors.accent,
                      fontSize: 22,
                      fontWeight: "800",
                    }}
                  >
                    {(b.first_name || "?").slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: colors.success,
                      textTransform: "uppercase",
                      letterSpacing: 0.6,
                    }}
                  >
                    {t("hostMoney.found")}
                  </Text>
                  <Text
                    style={[type.h3, { fontWeight: "800" }]}
                    numberOfLines={1}
                  >
                    {t("hostMoney.guestBags", {
                      name: b.first_name || t("hostMoney.guest"),
                      bags: t("hostMoney.bagsN", { count: b.bag_count ?? 0 }),
                    })}
                  </Text>
                  <Small numberOfLines={1}>
                    {[
                      spots.length > 1 ? b.spot_name : null,
                      result.mode === "checkin"
                        ? t("hostMoney.checkedInNow")
                        : t("hostMoney.readyRelease"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Small>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: space.md }}>
                {[
                  [t("hostMoney.dropAt"), b.drop_at],
                  [t("hostMoney.collectBy"), b.collect_by],
                ].map(([k, v]) => (
                  <View
                    key={k}
                    style={{
                      flex: 1,
                      backgroundColor: colors.surface,
                      borderRadius: radius.md,
                      padding: space.md,
                      gap: 2,
                    }}
                  >
                    <Text style={type.tiny}>{k}</Text>
                    <Text
                      style={[type.body, { fontWeight: "700", fontSize: 15 }]}
                    >
                      {dateTime(v, b.timezone)}
                    </Text>
                  </View>
                ))}
              </View>
              <Button
                title={
                  result.mode === "checkin"
                    ? t("hostMoney.checkIn")
                    : t("hostMoney.release")
                }
                onPress={() => proceed(result)}
              />
              <LinkText
                title={t("hostMoney.scanAnother")}
                onPress={() => setResult(null)}
                style={{ alignSelf: "center" }}
              />
            </View>
          ) : (
            <View style={{ gap: space.md }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.md,
                }}
              >
                <View
                  style={{ flex: 1, height: 1, backgroundColor: colors.border }}
                />
                <Text style={[type.small, { fontWeight: "600" }]}>
                  {t("hostMoney.orType")}
                </Text>
                <View
                  style={{ flex: 1, height: 1, backgroundColor: colors.border }}
                />
              </View>
              <Pressable
                accessibilityLabel={t("hostMoney.codeLabel")}
                onPress={() => input.current?.focus()}
                style={{
                  flexDirection: "row",
                  gap: space.sm,
                  justifyContent: "center",
                }}
              >
                {chars.map((ch, i) => {
                  const on = focused && i === Math.min(code.length, 5);
                  return (
                    <View
                      key={i}
                      style={{
                        flex: 1,
                        maxWidth: 56,
                        height: 64,
                        borderRadius: radius.md,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: on ? colors.bg : colors.surface,
                        borderWidth: on ? 2 : 1,
                        borderColor: on ? colors.accent : colors.border,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: MONO,
                          fontSize: 28,
                          fontWeight: "700",
                          color: colors.text,
                        }}
                      >
                        {ch.trim()}
                      </Text>
                    </View>
                  );
                })}
                <TextInput
                  ref={input}
                  value={code}
                  onChangeText={(v) => setCode(clean(v))}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={6}
                  returnKeyType="search"
                  onSubmitEditing={() => code.length === 6 && lookup({ code })}
                  accessibilityLabel={t("hostMoney.codeLabel")}
                  caretHidden
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    opacity: 0.02,
                    fontSize: 16,
                  }}
                />
              </Pressable>
              <Button
                title={t("hostMoney.lookup")}
                variant="primary"
                disabled={code.length < 6}
                loading={busy}
                onPress={() => lookup({ code })}
              />
            </View>
          )}
        </View>
      </ScrollView>
      <KeyboardRoom />
    </SafeAreaView>
  );
}
