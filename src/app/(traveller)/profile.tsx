import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import PreviewBanner from '@/components/PreviewBanner';
import { Avatar, Banner, Chip, Hero, ListRow, Row, Screen, Small } from '@/components/ui';
import i18n, { LANGUAGES } from '@/i18n';
import { callFn } from '@/lib/api';
import { updateProfile, useAuth, useProfile } from '@/lib/auth';
import { confirmAsync } from '@/lib/confirm';
import { switchMode } from '@/lib/mode';
import { usePreview } from '@/lib/preview';
import { useTeam, useWallet } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius, shadow, space, type } from '@/lib/theme';
import { appVersionLabel, checkForAppUpdate, restartApp } from '@/lib/updates';

const CURRENCIES = ['INR', 'GBP', 'EUR', 'USD'];

export default function Profile() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const profile = useProfile();
  const wallet = useWallet();
  const team = useTeam();
  const qc = useQueryClient();
  const { setLanguage, setDisplayCurrency } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [picker, setPicker] = useState<null | 'lang' | 'cur'>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const uid = session?.user.id;

  async function checkUpdates() {
    setChecking(true);
    setUpdateMsg(null);
    try {
      const r = await checkForAppUpdate();
      if (r === 'ready') return void (await restartApp());
      setUpdateMsg(t(r === 'latest' ? 'updates.latest' : 'updates.devNote'));
    } catch {
      setUpdateMsg(t('updates.failed'));
    } finally {
      setChecking(false);
    }
  }
  const lang = profile.data?.language ?? i18n.language;
  const cur = profile.data?.display_currency ?? null;

  async function changeLang(code: string) {
    i18n.changeLanguage(code);
    setLanguage(code);
    if (uid) await updateProfile(uid, { language: code }).catch(() => {});
    profile.refetch();
    setPicker(null);
  }
  async function changeCur(code: string) {
    setDisplayCurrency(code);
    if (uid) await updateProfile(uid, { display_currency: code }).catch(() => {});
    profile.refetch();
    setPicker(null);
  }
  async function signOut() {
    if (usePreview.getState().on) usePreview.getState().set(false);
    else await supabase.auth.signOut();
    qc.clear();
    router.replace('/sign-in');
  }
  async function deleteAccount() {
    if (!(await confirmAsync(t('profile.deleteConfirm')))) return;
    setErr(null);
    try {
      await callFn('delete_account', {});
      await signOut();
    } catch (e: any) {
      setErr(e.code === 'blocked' ? t('profile.deleteBlocked') : e.message);
    }
  }
  const name = profile.data?.name ?? session?.user.email?.split('@')[0] ?? '';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen>
        <PreviewBanner />
        <Hero>{t('profile.title')}</Hero>
        <View style={[{ borderRadius: radius.lg, padding: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.lg, backgroundColor: colors.bg, marginBottom: space.xl }, shadow]}>
          <Avatar name={name} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={type.h2}>{name}</Text>
            <Small>{session?.user.email}</Small>
          </View>
        </View>

        <Pressable
          onPress={() => router.push('/credits')}
          accessibilityRole="button"
          style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.lg }}>
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>{t('wallet.title')}</Text>
            <Small>{t('wallet.coins', { count: wallet.data?.coins ?? 0 })}</Small>
          </View>
          <Ionicons name="wallet-outline" size={36} color={colors.accent} />
        </Pressable>

        <Text style={[type.h2, { marginTop: space.lg, marginBottom: space.sm }]}>{t('profile.settings')}</Text>
        <ListRow icon="language-outline" title={t('profile.language')} subtitle={LANGUAGES.find((l) => l.code === lang)?.label} onPress={() => setPicker('lang')} />
        <ListRow icon="cash-outline" title={t('profile.currency')} subtitle={cur ?? '—'} onPress={() => setPicker('cur')} />

        <Text style={[type.h2, { marginTop: space.xl, marginBottom: space.sm }]}>{t('teams.title')}</Text>
        <ListRow
          icon="briefcase-outline"
          title={team.data ? team.data.name : t('teams.profileRow')}
          subtitle={team.data ? t(`teams.status_${team.data.status}`) : t('teams.profileSub')}
          onPress={() => router.push('/teams')}
        />

        <Text style={[type.h2, { marginTop: space.xl, marginBottom: space.sm }]}>{t('profile.hostingTitle')}</Text>
        <ListRow icon="storefront-outline" title={t('profile.switchToHost')} subtitle={t('profile.hostingSub')} onPress={() => switchMode(uid, 'host')} />

        <Text style={[type.h2, { marginTop: space.xl, marginBottom: space.sm }]}>{t('profile.legal')}</Text>
        <ListRow icon="document-text-outline" title={t('profile.terms')} onPress={() => router.push('/legal/terms')} />
        <ListRow icon="shield-outline" title={t('profile.privacy')} onPress={() => router.push('/legal/privacy')} />

        <Text style={[type.h2, { marginTop: space.xl, marginBottom: space.sm }]}>{t('updates.title')}</Text>
        <ListRow
          icon="refresh-outline"
          title={checking ? t('updates.checking') : t('updates.check')}
          subtitle={appVersionLabel(t)}
          onPress={checking ? undefined : checkUpdates}
        />
        {updateMsg ? <Banner text={updateMsg} tone="info" /> : null}

        {err ? <Banner text={err} tone="danger" /> : null}
        <View style={{ marginTop: space.xl }}>
          <ListRow icon="log-out-outline" title={t('profile.signOut')} onPress={signOut} />
          <ListRow icon="trash-outline" title={t('profile.delete')} danger onPress={deleteAccount} />
        </View>
        <View style={{ height: 80 }} />
      </Screen>

      {/* Floating pill, like a marketplace "switch to hosting" toggle. */}
      <Pressable
        onPress={() => switchMode(uid, 'host')}
        accessibilityRole="button"
        style={[{ position: 'absolute', bottom: space.xl, alignSelf: 'center', backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: space.xl, paddingVertical: 14, flexDirection: 'row', gap: 8, alignItems: 'center' }, shadow]}>
        <Ionicons name="swap-horizontal" size={18} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('profile.switchToHost')}</Text>
      </Pressable>

      <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setPicker(null)} />
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: space.xxxl }}>
          <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', gap: space.lg }}>
            <Text style={type.h2}>{picker === 'lang' ? t('profile.language') : t('profile.currency')}</Text>
            <Row style={{ flexWrap: 'wrap' }}>
              {picker === 'lang'
                ? LANGUAGES.map((l) => <Chip key={l.code} label={l.label} selected={lang === l.code} onPress={() => changeLang(l.code)} />)
                : CURRENCIES.map((c) => <Chip key={c} label={c} selected={cur === c} onPress={() => changeCur(c)} />)}
            </Row>
          </View>
        </View>
      </Modal>
    </View>
  );
}
