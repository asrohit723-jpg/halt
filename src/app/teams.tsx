import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Card, Chip, EmptyState, Field, Row, Screen, Section, Small } from '@/components/ui';
import { callFn, newRequestId } from '@/lib/api';
import { dateTime, money } from '@/lib/format';
import { useTeam } from '@/lib/queries';
import { colors, space, type } from '@/lib/theme';

/**
 * Halt for Teams: a company abroad subscribes once (Stripe Checkout, subscription mode, metered
 * US$0.50 per bag-hour). Staff join with an invite code and book without paying each time; the
 * company gets one monthly invoice. The admin sees usage and Stripe's upcoming invoice here.
 */
export default function Teams() {
  const { t } = useTranslation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const team = useTeam();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const rid = useRef({ create: newRequestId(), join: newRequestId() });
  const tm = team.data;

  const refresh = () => qc.invalidateQueries({ queryKey: ['team'] });

  async function create(companyName: string) {
    if (companyName.trim().length < 2) return setErr(t('teams.nameNeeded'));
    setBusy('create');
    setErr(null);
    try {
      const returnBase = Platform.OS === 'web' ? `${window.location.origin}/teams` : Linking.createURL('teams');
      const r = await callFn<{ url: string }>('team_create', { name: companyName.trim(), return_base: returnBase }, { requestId: rid.current.create });
      rid.current.create = newRequestId();
      if (Platform.OS === 'web') return window.location.assign(r.url);
      await WebBrowser.openAuthSessionAsync(r.url, returnBase, { preferEphemeralSession: true }); // no "wants to use stripe.com to Sign In" alert
      // The webhook activates the team; check a few times.
      for (const ms of [0, 1500, 4000, 8000]) setTimeout(refresh, ms);
    } catch (e: any) {
      setErr(e.message);
      rid.current.create = newRequestId();
    } finally {
      setBusy(null);
    }
  }

  /** Stripe Customer Portal: the company card, billing details, every invoice, cancel the plan. */
  async function openPortal() {
    setErr(null);
    try {
      const back = Platform.OS === 'web' ? `${window.location.origin}/teams` : Linking.createURL('teams');
      const r = await callFn<{ url: string }>('team_portal', { return_url: back }, { mutating: false });
      if (Platform.OS === 'web') return window.location.assign(r.url);
      await WebBrowser.openAuthSessionAsync(r.url, back, { preferEphemeralSession: true });
      refresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function join() {
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length !== 8) return setErr(t('teams.codeNeeded'));
    setBusy('join');
    setErr(null);
    try {
      await callFn('team_join', { code: c }, { requestId: rid.current.join });
      setCode('');
      refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      rid.current.join = newRequestId();
      setBusy(null);
    }
  }

  async function copyCode() {
    if (!tm?.invite_code) return;
    await Clipboard.setStringAsync(tm.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const statusTone = { active: 'success', pending: 'warning', past_due: 'danger', canceled: 'neutral' } as const;
  const preview = tm?.preview ?? null;
  const updating = !!preview && (tm?.expected_cents ?? 0) > preview.total;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t('teams.title') }} />
      {from === 'checkout' ? <Banner tone="success" text={t('teams.back')} /> : null}

      {!tm ? (
        <>
          <Card style={{ backgroundColor: colors.ink, borderColor: colors.ink, gap: 8 }}>
            <Row style={{ gap: space.sm, alignItems: 'center' }}>
              <Ionicons name="briefcase" size={20} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{t('teams.title')}</Text>
            </Row>
            <Text style={{ color: '#fff', opacity: 0.85, fontSize: 15, lineHeight: 22 }}>{t('teams.intro')}</Text>
          </Card>

          <Section title={t('teams.createTitle')}>
            <Field label={t('teams.companyName')} icon="business-outline" placeholder="Acme Travel Ltd" value={name} onChangeText={setName} autoCapitalize="words" returnKeyType="go" onSubmitEditing={() => create(name)} testID="team-name" />
            <Button title={t('teams.start')} icon="card-outline" onPress={() => create(name)} loading={busy === 'create'} testID="team-start" />
            <Small style={{ marginTop: space.sm }}>{t('teams.startNote')}</Small>
          </Section>

          <Section title={t('teams.joinTitle')}>
            <Field
              label={t('teams.inviteCode')}
              icon="key-outline"
              placeholder="7QK2M9XA"
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={9}
              returnKeyType="go"
              onSubmitEditing={join}
              style={{ fontSize: 20, letterSpacing: 4, fontWeight: '700' }}
              testID="team-code"
            />
            <Button title={t('teams.join')} variant="secondary" icon="people-outline" onPress={join} loading={busy === 'join'} testID="team-join" />
          </Section>
        </>
      ) : (
        <>
          <Card style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[type.h2, { marginTop: 0, flex: 1 }]} numberOfLines={2}>
                {tm.name}
              </Text>
              <Chip label={t(`teams.status_${tm.status}`)} tone={statusTone[tm.status]} />
            </Row>
            <Small>{tm.role === 'admin' ? t('teams.youAdmin', { count: tm.members ?? 1 }) : t('teams.memberNote', { name: tm.name })}</Small>
          </Card>

          {tm.status === 'pending' && tm.role === 'admin' ? (
            <>
              <Banner tone="warning" text={t('teams.pending')} />
              <Button title={t('teams.continue')} icon="card-outline" onPress={() => create(tm.name)} loading={busy === 'create'} />
            </>
          ) : null}
          {tm.status === 'pending' && tm.role === 'member' ? <Banner tone="info" text={t('teams.pendingMember')} /> : null}
          {tm.status === 'past_due' ? <Banner tone="danger" text={t('teams.pastDue')} /> : null}
          {tm.status === 'canceled' ? <Banner tone="info" text={t('teams.canceled')} /> : null}

          {tm.role === 'admin' ? (
            <>
              <Section title={t('teams.inviteTitle')}>
                <Row style={{ alignItems: 'center', gap: space.md }}>
                  <Text selectable style={{ fontSize: 28, fontWeight: '800', letterSpacing: 4, color: colors.text, flex: 1 }} testID="team-invite">
                    {tm.invite_code}
                  </Text>
                  <Button title={copied ? t('teams.copied') : t('teams.copy')} variant="secondary" icon="copy-outline" onPress={copyCode} />
                </Row>
                <Small>{t('teams.inviteSub')}</Small>
              </Section>

              <Section title={t('teams.usageTitle')}>
                <Row style={{ gap: space.md }}>
                  <Card style={{ flex: 1, gap: 4 }}>
                    <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>{fmtHours(tm.bag_hours_month ?? 0)}</Text>
                    <Small>{t('teams.bagHoursOf', { cap: tm.cap })}</Small>
                  </Card>
                  <Card style={{ flex: 1, gap: 4 }}>
                    <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }} testID="team-invoice">
                      {preview ? money(preview.total, preview.currency.toUpperCase()) : '—'}
                    </Text>
                    <Small>{updating ? t('teams.updating') : t('teams.invoiceTitle')}</Small>
                  </Card>
                </Row>
                <Small style={{ marginTop: space.sm }}>
                  {preview?.period_end ? t('teams.invoiceSub', { date: dateTime(preview.period_end * 1000) }) : t('teams.noInvoice')}
                </Small>
                <Button title={t('teams.refresh')} variant="secondary" icon="refresh-outline" onPress={refresh} loading={team.isFetching} style={{ marginTop: space.md }} />
                <Button title={t('teams.manageBilling')} variant="secondary" icon="card-outline" onPress={openPortal} style={{ marginTop: space.sm }} testID="team-portal" />
              </Section>

              <Section title={t('teams.recentTitle')}>
                {(tm.recent ?? []).length === 0 ? <EmptyState icon="briefcase-outline" text={t('teams.noRecent')} /> : null}
                {(tm.recent ?? []).map((r) => (
                  <Row key={r.id} style={{ paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, gap: space.md }}>
                    <View style={{ flex: 1 }}>
                      <Text style={type.body}>{[r.first_name, r.spot].filter(Boolean).join(' · ')}</Text>
                      <Small>
                        {dateTime(r.drop_at)} · {t('common.bags', { count: r.bags })}
                      </Small>
                    </View>
                    <Text style={{ fontWeight: '700', color: colors.text }}>{r.bag_hours != null ? t('teams.hoursShort', { h: fmtHours(r.bag_hours) }) : t(`status.${r.status}`)}</Text>
                  </Row>
                ))}
              </Section>
            </>
          ) : null}
        </>
      )}

      {err ? <Banner tone="danger" text={err} /> : null}
    </Screen>
  );
}

function fmtHours(h: number) {
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}
