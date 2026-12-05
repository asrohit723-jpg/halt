// Review a finished bag drop: spot header, big stars with a label, quick tags, a comment and a success state.
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/lib/text";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Banner, Button, Field, Screen, SpotPhoto } from "@/components/ui";
import i18n from "@/i18n";
import { callFn, newRequestId } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useBooking } from "@/lib/queries";
import { colors, radius, shadowSm, space, type } from "@/lib/theme";

const TAGS = [
  "friendly",
  "careful",
  "easy_to_find",
  "great_food",
  "closed_early",
  "refused_bag",
  "kept_waiting",
  "hard_to_find",
];

export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const b = useBooking(id).data;
  const qc = useQueryClient();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rid = useRef(newRequestId());
  const name = b?.spots.name ?? "";

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await callFn(
        "submit_review",
        {
          booking_id: id,
          stars,
          tags,
          comment: comment.trim() || undefined,
          language: i18n.language.slice(0, 2),
        },
        { requestId: rid.current },
      );
      qc.invalidateQueries({ queryKey: ["booking", id] });
      setDone(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen
        edges={[]}
        footer={
          <Button title={t("reviewUi.done")} onPress={() => router.back()} />
        }
      >
        <Stack.Screen options={{ title: t("booking.review") }} />
        <View
          style={{
            alignItems: "center",
            gap: space.md,
            marginTop: space.xxxl,
            paddingHorizontal: space.lg,
          }}
        >
          <View
            style={{
              width: 96,
              height: 96,
              borderRadius: 48,
              backgroundColor: colors.accentSoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="checkmark-circle" size={64} color={colors.accent} />
          </View>
          <Text style={[type.title, { textAlign: "center" }]}>
            {t("reviewUi.doneTitle")}
          </Text>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Ionicons
                key={n}
                name={n <= stars ? "star" : "star-outline"}
                size={26}
                color={n <= stars ? colors.accent : colors.border}
              />
            ))}
          </View>
          <Text
            style={[type.body, { textAlign: "center", color: colors.muted }]}
          >
            {t("reviewUi.doneText", { spot: name })}
          </Text>
        </View>
      </Screen>
    );
  }

  // Good rating: lead with the positive tags; poor rating: lead with the problems.
  const negative = new Set([
    "closed_early",
    "refused_bag",
    "kept_waiting",
    "hard_to_find",
  ]);
  const ordered =
    stars && stars <= 3
      ? [...TAGS].sort(
          (x, y) => Number(negative.has(y)) - Number(negative.has(x)),
        )
      : TAGS;

  return (
    <Screen
      edges={[]}
      footer={
        <Button
          title={stars ? t("reviewUi.submit") : t("reviewUi.pickStars")}
          disabled={!stars}
          loading={busy}
          onPress={submit}
        />
      }
    >
      <Stack.Screen options={{ title: t("booking.review") }} />

      <View
        style={[
          {
            flexDirection: "row",
            alignItems: "center",
            gap: space.md,
            padding: space.sm,
            borderRadius: radius.lg,
            backgroundColor: colors.bg,
            borderWidth: 1,
            borderColor: colors.border,
          },
          shadowSm,
        ]}
      >
        {b ? (
          <SpotPhoto
            seed={b.spot_id}
            spotType={b.spots.type}
            height={72}
            style={{ width: 72 }}
          />
        ) : (
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: radius.md,
              backgroundColor: colors.surface,
            }}
          />
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[type.h3, { fontWeight: "700" }]} numberOfLines={2}>
            {t("review.title", { spot: name })}
          </Text>
          {b ? (
            <Text style={type.small}>
              {t("reviewUi.dropOn", {
                date: dateTime(b.drop_at, b.spots.timezone),
              })}
            </Text>
          ) : null}
        </View>
      </View>

      <View
        style={{
          alignItems: "center",
          marginTop: space.xxl,
          marginBottom: space.xl,
        }}
      >
        <View style={{ flexDirection: "row", gap: 2 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              onPress={() => setStars(n)}
              accessibilityRole="button"
              accessibilityLabel={`${n} · ${t(`reviewUi.star${n}`)}`}
              accessibilityState={{ selected: n === stars }}
              hitSlop={4}
              style={({ pressed }) => [
                { padding: 5 },
                pressed && { transform: [{ scale: 0.88 }] },
              ]}
            >
              <Ionicons
                name={n <= stars ? "star" : "star-outline"}
                size={50}
                color={n <= stars ? colors.accent : colors.borderStrong}
              />
            </Pressable>
          ))}
        </View>
        <Text
          style={{
            marginTop: space.sm,
            fontSize: 20,
            fontWeight: "800",
            color: stars ? colors.accent : colors.faint,
            minHeight: 26,
          }}
        >
          {stars ? t(`reviewUi.star${stars}`) : t("reviewUi.tapToRate")}
        </Text>
      </View>

      <Text style={[type.h3, { marginBottom: space.md }]}>
        {t("reviewUi.tagsTitle")}
      </Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: space.sm,
          marginBottom: space.xl,
        }}
      >
        {ordered.map((tag) => {
          const on = tags.includes(tag);
          return (
            <Pressable
              key={tag}
              onPress={() =>
                setTags(on ? tags.filter((x) => x !== tag) : [...tags, tag])
              }
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 14,
                  minHeight: 40,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: on ? colors.accent : colors.border,
                  backgroundColor: on ? colors.accentSoft : colors.bg,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              {on ? (
                <Ionicons name="checkmark" size={16} color={colors.accent} />
              ) : null}
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: "600",
                  color: on ? colors.accent : colors.text,
                }}
              >
                {t(`tags.${tag}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[type.h3, { marginBottom: space.md }]}>
        {t("reviewUi.commentTitle")}
      </Text>
      <Field
        value={comment}
        onChangeText={setComment}
        placeholder={t("review.comment")}
        multiline
        style={{ minHeight: 110 }}
        maxLength={1000}
      />
      {error ? <Banner text={error} tone="danger" /> : null}
    </Screen>
  );
}
