import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import {
  Banner,
  Card,
  CoinIcon,
  EmptyState,
  ListGroup,
  Row,
  Screen,
  Section,
  Segmented,
  Small,
} from "@/components/ui";
import { callFn, newRequestId } from "@/lib/api";
import { dateTime, money } from "@/lib/format";
import { useMarkets, useWallet } from "@/lib/queries";
import { colors, radius, space, type } from "@/lib/theme";
import { packCoins } from "@shared/pricing.ts";

/**
 * Halt Wallet: Halt Coins are reward points (5 % back on card stays, 50 on sign-up) that can also be
 * bought through Stripe Checkout. A traveller may pay a booking with coins; card stays the default.
 */
export default function Wallet() {
  const { t } = useTranslation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const wallet = useWallet();
  const markets = useMarkets();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rid = useRef<Record<string, string>>({});
  const coins = wallet.data?.coins ?? 0;
  const [market, setMarket] = useState<string | null>(null);
  const list = markets.data ?? [];
  const sel = list.find((m) => m.code === market) ?? list[0];
  const inr = (markets.data ?? []).find((m) => m.currency === "INR");
  const gbp = (markets.data ?? []).find((m) => m.currency === "GBP");

  async function buy(market: string, amount: number) {
    const k = `${market}:${amount}`;
    setBusy(k);
    setErr(null);
    try {
      const returnBase =
        Platform.OS === "web"
          ? `${window.location.origin}/credits`
          : Linking.createURL("credits");
      const r = await callFn<{ url: string }>(
        "buy_credits",
        { market, amount, return_base: returnBase },
        { requestId: (rid.current[k] ??= newRequestId()) },
      );
      if (Platform.OS === "web") return window.location.assign(r.url);
      await WebBrowser.openAuthSessionAsync(r.url, returnBase);
      // The webhook adds the coins; check a few times.
      for (const ms of [1500, 4000, 8000])
        setTimeout(() => qc.invalidateQueries({ queryKey: ["wallet"] }), ms);
    } catch (e: any) {
      setErr(e.message);
      delete rid.current[k];
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("wallet.title") }} />
      {from === "checkout" ? (
        <Banner tone="success" text={t("wallet.bought")} />
      ) : null}

      <Card
        style={{ backgroundColor: colors.ink, borderColor: colors.ink, gap: 6 }}
      >
        <Row style={{ gap: space.sm, alignItems: "center" }}>
          <CoinIcon size={24} />
          <Text
            style={{
              color: "#fff",
              opacity: 0.8,
              fontSize: 14,
              fontWeight: "600",
            }}
          >
            {t("wallet.title")}
          </Text>
        </Row>
        <Text
          style={{
            color: "#fff",
            fontSize: 34,
            fontWeight: "800",
            letterSpacing: -0.5,
          }}
          testID="coin-balance"
        >
          {t("wallet.coins", { count: coins })}
        </Text>
        {inr && gbp ? (
          <Text style={{ color: "#fff", opacity: 0.75, fontSize: 13 }}>
            {t("wallet.worth", {
              inr: money(coins * inr.coin_value, "INR"),
              gbp: money(coins * gbp.coin_value, "GBP"),
            })}
          </Text>
        ) : null}
      </Card>

      <Section title={t("wallet.howTitle")}>
        <Text style={[type.body, { lineHeight: 22, color: colors.muted }]}>
          {t("wallet.how")}
        </Text>
      </Section>

      <Section title={t("wallet.buyTitle")}>
        {list.length > 1 && sel ? (
          <Segmented
            items={list.map((m) => ({ key: m.code, label: m.currency }))}
            value={sel.code}
            onChange={setMarket}
          />
        ) : null}
        {sel ? (
          <ListGroup style={{ marginTop: space.md }}>
            {(sel.credit_packs as number[]).map((amt) => {
              const n = packCoins(amt, sel.coin_value);
              const base = Math.floor(amt / sel.coin_value);
              const pct = base ? Math.round(((n - base) / base) * 100) : 0;
              const k = `${sel.code}:${amt}`;
              return (
                <Pressable
                  key={amt}
                  onPress={() => buy(sel.code, amt)}
                  disabled={!!busy}
                  accessibilityRole="button"
                  accessibilityLabel={t("wallet.pack", {
                    coins: n,
                    price: money(amt, sel.currency),
                  })}
                  style={({ pressed }) => [
                    styles.pack,
                    pressed && { backgroundColor: colors.surfaceAlt },
                  ]}
                >
                  <View style={{ width: 34, alignItems: "center" }}>
                    <CoinIcon size={28} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[type.body, { fontWeight: "700" }]}>
                      {t("wallet.coins", { count: n })}
                    </Text>
                    {pct ? (
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: colors.success,
                        }}
                      >
                        {t("wallet.bonus", { pct })}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.price}>
                    {busy === k ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text
                        style={{
                          color: "#fff",
                          fontWeight: "700",
                          fontSize: 15,
                        }}
                      >
                        {money(amt, sel.currency)}
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </ListGroup>
        ) : null}
        {err ? <Banner tone="danger" text={err} /> : null}
      </Section>

      <Section title={t("wallet.history")}>
        {(wallet.data?.history ?? []).length === 0 ? (
          <EmptyState icon="receipt-outline" text={t("wallet.noHistory")} />
        ) : null}
        {(wallet.data?.history ?? []).length ? (
          <ListGroup style={{ marginTop: 0 }}>
            {(wallet.data?.history ?? []).map((h) => (
              <Row
                key={h.id}
                style={{
                  paddingVertical: space.md,
                  paddingHorizontal: space.lg,
                  gap: space.md,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: radius.pill,
                    backgroundColor:
                      h.amount >= 0 ? colors.successSoft : colors.surface,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons
                    name={h.amount >= 0 ? "arrow-down" : "arrow-up"}
                    size={16}
                    color={h.amount >= 0 ? colors.success : colors.text}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.body}>
                    {t(`wallet.reason.${h.reason}`, { defaultValue: h.reason })}
                  </Text>
                  <Small>{dateTime(h.created_at)}</Small>
                </View>
                <Text
                  style={{
                    fontWeight: "700",
                    color: h.amount >= 0 ? colors.success : colors.text,
                  }}
                >
                  {h.amount >= 0 ? "+" : "−"}
                  {Math.abs(h.amount)}
                </Text>
              </Row>
            ))}
          </ListGroup>
        ) : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pack: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 64,
  },
  price: {
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    minHeight: 36,
    minWidth: 84,
    alignItems: "center",
    justifyContent: "center",
  },
});
