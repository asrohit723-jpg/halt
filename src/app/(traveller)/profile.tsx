import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Card, Chip, H2, LinkText, Row, Screen, Small, Title } from '@/components/ui';
import { LANGUAGES } from '@/i18n';
import i18n from '@/i18n';
import { callFn } from '@/lib/api';
import { confirmAsync } from '@/lib/confirm';
import { useCredits } from '@/lib/queries';
import { updateProfile, useAuth, useProfile } from '@/lib/auth';
import { money } from '@/lib/format';
import { switchMode } from '@/lib/mode';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { space } from '@/lib/theme';

const CURRENCIES = ['INR', 'GBP', 'EUR', 'USD'];

export default function Profile() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const profile = useProfile();
  const credits = useCredits();
  const { setLanguage, setDisplayCurrency } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const uid = session?.user.id;
  const lang = profile.data?.language ?? i18n.language;
  const cur = profile.data?.display_currency ?? null;

  async function changeLang(code: string) {
    i18n.changeLanguage(code);
    setLanguage(code);
    if (uid) await updateProfile(uid, { language: code }).catch(() => {});
    profile.refetch();
  }
  async function changeCur(code: string) {
    setDisplayCurrency(code);
    if (uid) await updateProfile(uid, { display_currency: code }).catch(() => {});
    profile.refetch();
  }
  async function deleteAccount() {
    if (!(await confirmAsync(t('profile.deleteConfirm')))) return;
    setDeleting(true);
    setErr(null);
    try {
      await callFn('delete_account', {});
      await supabase.auth.signOut();
      router.replace('/sign-in');
    } catch (e: any) {
      setErr(e.code === 'blocked' ? t('profile.deleteBlocked') : e.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen>
      <Title>{t('profile.title')}</Title>
      <Body muted>{session?.user.email}</Body>

      <H2>{t('profile.credits')}</H2>
      <Card>
        {(credits.data ?? []).filter((c) => c.amount > 0).length ? (
          credits.data!.filter((c) => c.amount > 0).map((c) => <Body key={c.currency}>{money(c.amount, c.currency)}</Body>)
        ) : (
          <Body muted>{money(0, 'INR')}</Body>
        )}
        <Small>{t('profile.creditsNote')}</Small>
        <Button title={t('profile.buyCredits')} variant="secondary" onPress={() => router.push('/credits')} />
      </Card>

      <H2>{t('profile.language')}</H2>
      <Row style={{ flexWrap: 'wrap' }}>
        {LANGUAGES.map((l) => (
          <Chip key={l.code} label={l.label} selected={lang === l.code} onPress={() => changeLang(l.code)} />
        ))}
      </Row>

      <H2>{t('profile.currency')}</H2>
      <Row style={{ flexWrap: 'wrap' }}>
        {CURRENCIES.map((c) => (
          <Chip key={c} label={c} selected={cur === c} onPress={() => changeCur(c)} />
        ))}
      </Row>

      <View style={{ marginTop: space.xl, gap: space.md }}>
        <Button title={t('profile.switchToHost')} onPress={() => switchMode(uid, 'host')} />
        <LinkText title={t('profile.terms')} onPress={() => router.push('/legal/terms')} />
        <LinkText title={t('profile.privacy')} onPress={() => router.push('/legal/privacy')} />
        <Button title={t('profile.signOut')} variant="secondary" onPress={() => supabase.auth.signOut().then(() => router.replace('/sign-in'))} />
        {err ? <Banner text={err} tone="danger" /> : null}
        <Button title={t('profile.delete')} variant="danger" onPress={deleteAccount} loading={deleting} />
      </View>
    </Screen>
  );
}
