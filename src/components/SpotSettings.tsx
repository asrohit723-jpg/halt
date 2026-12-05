// Building blocks for the host "My spot" tab: section headers, the "closed for today" card, the
// "before you close" sheet (stay open until a handover time, or move arriving guests) and the offer card.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';

import TimePicker from '@/components/TimePicker';
import { Button, Small } from '@/components/ui';
import { time } from '@/lib/format';
import { colors, radius, shadowSm, space } from '@/lib/theme';

export function SectionHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionHead}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Small style={{ marginTop: 2 }}>{subtitle}</Small> : null}
      </View>
      {right}
    </View>
  );
}

export function SettingsCard({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// ------------------------------------------------------------------ closed today

/** The "Closed today" switch (open state) or the "Closed for today · Reopen" card (closed state). */
export function TodayCard({ closed, onToggle, status }: { closed: boolean; onToggle: (closed: boolean) => void; status?: string }) {
  const { t } = useTranslation();
  if (closed) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.accentSoft,
            borderColor: colors.accentSoft,
            gap: space.md,
          },
        ]}>
        <View style={styles.iconRow}>
          <View style={[styles.iconCircle, { backgroundColor: colors.bg }]}>
            <Ionicons name="moon" size={20} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{t('hostSpot.closedTitle')}</Text>
            <Small>{t('hostSpot.closedSub')}</Small>
          </View>
        </View>
        <Button title={t('hostSpot.reopen')} icon="sunny-outline" onPress={() => onToggle(false)} />
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <View style={styles.iconRow}>
        <View style={[styles.iconCircle, { backgroundColor: colors.successSoft }]}>
          <Ionicons name="sunny" size={20} color={colors.success} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{status ?? t('hostSpot.openTitle')}</Text>
          <Small>{t('hostSpot.openSub')}</Small>
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={() => onToggle(true)} style={({ pressed }) => [styles.closeBtn, pressed && { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name="moon-outline" size={18} color={colors.text} />
        <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>{t('host.closedToday')}</Text>
      </Pressable>
    </View>
  );
}

// ------------------------------------------------------------------ before you close

export interface Conflict {
  patch: Record<string, unknown>;
  bags: number;
  bookings: number;
}

/**
 * Shown when closing (or shortening hours) would affect bags inside or guests arriving.
 * "Stay open until" sets a handover time; "Move guests" asks the server to re-plan arriving bookings
 * (bags already inside still need a handover time, so it is sent along).
 */
export function ClosureSheet({
  conflict,
  until,
  onUntil,
  timezone,
  now,
  onCancel,
  onConfirm,
}: {
  conflict: Conflict | null;
  until: Date;
  onUntil: (d: Date) => void;
  timezone: string;
  now: number;
  onCancel: () => void;
  onConfirm: (extra: { handover_until?: string; move_bookings?: boolean }) => void;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  if (!conflict) return null;
  const { bags, bookings } = conflict;
  const summary = [bags > 0 ? t('hostSpot.bagsInside', { count: bags }) : null, bookings > 0 ? t('hostSpot.guestsArriving', { count: bookings }) : null]
    .filter(Boolean)
    .join(' · ');
  const label = time(until, timezone);
  return (
    <>
      <Modal visible transparent animationType="slide" onRequestClose={onCancel}>
        <View style={styles.backdrop}>
          <Pressable style={{ flex: 1 }} onPress={onCancel} accessibilityLabel={t('common.cancel')} />
          <View style={styles.sheet}>
            <View style={styles.grabber} />
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.warningSoft,
                  alignSelf: 'flex-start',
                },
              ]}>
              <Ionicons name="bag-handle" size={20} color={colors.warning} />
            </View>
            <Text style={styles.sheetTitle}>{t('hostSpot.sheetTitle')}</Text>
            <View style={styles.summary}>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: '700',
                  color: colors.warning,
                }}>
                {summary}
              </Text>
            </View>

            <View style={styles.option}>
              <Text style={styles.optionTitle}>{t('hostSpot.optStay')}</Text>
              <Small>{bags > 0 ? t('hostSpot.optStaySubBags') : t('hostSpot.optStaySub')}</Small>
              <Pressable accessibilityRole="button" accessibilityLabel={t('hostSpot.changeTime')} onPress={() => setPicking(true)} style={styles.timePill}>
                <Ionicons name="time-outline" size={20} color={colors.accent} />
                <Text
                  style={{
                    fontSize: 20,
                    fontWeight: '800',
                    color: colors.accent,
                    fontVariant: ['tabular-nums'],
                  }}>
                  {label}
                </Text>
                <Ionicons name="chevron-down" size={16} color={colors.accent} />
              </Pressable>
              <Button title={t('host.stayOpen', { time: label })} onPress={() => onConfirm({ handover_until: until.toISOString() })} />
            </View>

            {bookings > 0 ? (
              <View style={styles.option}>
                <Text style={styles.optionTitle}>{t('hostSpot.optMove')}</Text>
                <Small>{bags > 0 ? t('hostSpot.optMoveSubBags', { time: label }) : t('hostSpot.optMoveSub')}</Small>
                <Button
                  title={t('hostSpot.moveGuests', { count: bookings })}
                  variant="secondary"
                  onPress={() =>
                    onConfirm(
                      bags > 0
                        ? {
                            move_bookings: true,
                            handover_until: until.toISOString(),
                          }
                        : { move_bookings: true },
                    )
                  }
                />
              </View>
            ) : null}

            <Button title={t('hostSpot.keepOpen')} variant="ghost" onPress={onCancel} />
          </View>
          {/* Inside this sheet: on iPhone a second sheet only shows when it opens from the first. */}
          <TimePicker visible={picking} value={until} min={new Date(now)} onClose={() => setPicking(false)} onPick={onUntil} />
        </View>
      </Modal>
    </>
  );
}

// ------------------------------------------------------------------ offer

const LINK = /https?:|www\.|\.[a-z]{2,4}\//i;

export function OfferCard({
  saved,
  value,
  onChange,
  busy,
  onSave,
  spotName,
  spotType,
}: {
  saved: string;
  value: string;
  onChange: (v: string) => void;
  busy: boolean;
  onSave: (v: string | null) => void;
  spotName: string;
  spotType: string;
}) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const trimmed = value.trim();
  const changed = trimmed !== saved.trim();
  const hasLink = LINK.test(value);
  const suggestions = [t('hostSpot.sug1'), t('hostSpot.sug2'), t('hostSpot.sug3'), t('hostSpot.sug4')];
  return (
    <View style={styles.card}>
      <View style={styles.iconRow}>
        <View style={[styles.iconCircle, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="gift" size={20} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{t('hostSpot.offerTitle')}</Text>
          <Small>{t('hostSpot.offerExplain')}</Small>
        </View>
      </View>

      <View style={styles.chipWrap}>
        {suggestions.map((s) => (
          <Pressable key={s} accessibilityRole="button" onPress={() => onChange(s)} style={({ pressed }) => [styles.sug, value === s && styles.sugOn, pressed && { opacity: 0.6 }]}>
            <Text style={[styles.sugText, value === s && { color: colors.onAccent }]}>{s}</Text>
          </Pressable>
        ))}
      </View>

      <View style={[styles.inputWrap, focused && { borderColor: colors.ink, backgroundColor: colors.bg }, hasLink && { borderColor: colors.danger }]}>
        <TextInput
          value={value}
          onChangeText={onChange}
          maxLength={80}
          placeholder={t('hostSpot.offerPlaceholder')}
          placeholderTextColor={colors.faint}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
          accessibilityLabel={t('hostSpot.offerTitle')}
        />
        <Text
          style={{
            fontSize: 12,
            color: value.length >= 70 ? colors.warning : colors.faint,
            fontVariant: ['tabular-nums'],
          }}>
          {value.length}/80
        </Text>
      </View>
      <Small style={hasLink ? { color: colors.danger } : undefined}>{hasLink ? t('hostSpot.noLinks') : t('hostSpot.noLinksHint')}</Small>

      <View>
        <Text style={styles.previewLabel}>{t('hostSpot.preview')}</Text>
        <View style={styles.preview}>
          <View style={styles.previewThumb}>
            <Ionicons
              name={spotType === 'hotel' ? 'bed-outline' : spotType === 'shop' ? 'storefront-outline' : spotType === 'restaurant' ? 'restaurant-outline' : 'cafe-outline'}
              size={22}
              color={colors.muted}
            />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }} numberOfLines={1}>
              {spotName}
            </Text>
            <Small numberOfLines={1}>{t(`spotType.${spotType}`, { defaultValue: '' })}</Small>
            {trimmed ? (
              <Text
                style={{
                  fontSize: 14,
                  lineHeight: 19,
                  color: colors.accent,
                  fontWeight: '600',
                }}>
                🎁 {trimmed}
              </Text>
            ) : (
              <Small style={{ fontStyle: 'italic', color: colors.faint }}>{t('hostSpot.previewEmpty')}</Small>
            )}
          </View>
        </View>
      </View>

      {changed || saved ? (
        <View style={{ gap: space.xs }}>
          {changed ? <Button title={t('common.save')} loading={busy} disabled={hasLink} onPress={() => onSave(trimmed || null)} /> : null}
          {saved ? <Button title={t('hostSpot.removeOffer')} variant="ghost" onPress={() => onSave(null)} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  sectionTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.2,
  },
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '700',
    color: colors.text,
  },
  closeBtn: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    paddingBottom: space.xxxl,
    gap: space.md,
    ...shadowSm,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: space.sm,
  },
  sheetTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.3,
  },
  summary: {
    alignSelf: 'flex-start',
    backgroundColor: colors.warningSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
  },
  optionTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  timePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    marginVertical: space.xs,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sug: {
    paddingHorizontal: 14,
    minHeight: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  sugOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  sugText: { fontSize: 14, fontWeight: '600', color: colors.text },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
  },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 12 },
  previewLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: space.sm,
  },
  preview: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  previewThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
