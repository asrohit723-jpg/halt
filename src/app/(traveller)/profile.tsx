import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import PreviewBanner from '@/components/PreviewBanner';
import { Banner, Chip, CoinIcon, Hero, ListGroup, ListRow, PressCard, Row, Screen, Small } from '@/components/ui';
import i18n, { LANGUAGES } from '@/i18n';
import { callFn } from '@/lib/api';
import { updateProfile, useAuth, useProfile } from '@/lib/auth';
import { confirmAsync } from '@/lib/confirm';
import { switchMode } from '@/lib/mode';
import { useRoles } from '@/lib/roles';
import { usePreview } from '@/lib/preview';
import { useTeam, useWallet } from '@/lib/queries';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, type } from '@/lib/theme';
import { appVersionLabel, checkForAppUpdate, restartApp } from '@/lib/updates';
import GuestPrompt from '@/components/GuestPrompt';

const CURRENCIES = ['INR', 'GBP', 'EUR', 'USD'];

function Profile() {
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
  const roles = useRoles();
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
        {/* Who you are */}
        <Row style={{ gap: space.lg, marginBottom: space.sm }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>{(name || '?').trim().charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={type.h2} numberOfLines={1}>
              {name}
            </Text>
            <Small numberOfLines={1}>{session?.user.email}</Small>
          </View>
        </Row>

        {/* Wallet: the balance at a glance */}
        <PressCard onPress={() => router.push('/credits')} style={{ marginTop: space.lg }} testID="wallet-card">
          <View style={{ backgroundColor: colors.ink, padding: space.xl, gap: 4 }}>
            <Row style={{ gap: space.sm }}>
              <CoinIcon size={22} />
              <Text style={{ color: '#fff', opacity: 0.8, fontSize: 14, fontWeight: '600', flex: 1 }}>{t('wallet.title')}</Text>
              <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
            </Row>
            <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', letterSpacing: -0.4 }}>{t('wallet.coins', { count: wallet.data?.coins ?? 0 })}</Text>
          </View>
        </PressCard>

        <ListGroup title={roles.isHost ? t('profile.hostingTitle') : t('profile.more')}>
          {/* The switch only shows for people who both travel and host. */}
          {roles.isHost ? <ListRow icon="storefront-outline" title={t('profile.switchToHost')} subtitle={t('profile.hostingSub')} onPress={() => switchMode(uid, 'host')} /> : null}
          <ListRow
            icon="briefcase-outline"
            title={team.data ? team.data.name : t('teams.profileRow')}
            subtitle={team.data ? t(`teams.status_${team.data.status}`) : t('teams.profileSub')}
            onPress={() => router.push('/teams')}
          />
        </ListGroup>

        <ListGroup title={t('profile.settings')}>
          <ListRow icon="language-outline" title={t('profile.language')} subtitle={LANGUAGES.find((l) => l.code === lang)?.label} onPress={() => setPicker('lang')} />
          <ListRow icon="cash-outline" title={t('profile.currency')} subtitle={cur ?? '—'} onPress={() => setPicker('cur')} />
          <ListRow
            icon="refresh-outline"
            title={checking ? t('updates.checking') : t('updates.check')}
            subtitle={appVersionLabel(t)}
            onPress={checking ? undefined : checkUpdates}
          />
        </ListGroup>
        {updateMsg ? <Banner text={updateMsg} tone="info" /> : null}

        <ListGroup title={t('profile.legal')}>
          <ListRow icon="document-text-outline" title={t('profile.terms')} onPress={() => router.push('/legal/terms')} />
          <ListRow icon="shield-outline" title={t('profile.privacy')} onPress={() => router.push('/legal/privacy')} />
        </ListGroup>

        {err ? <Banner text={err} tone="danger" /> : null}
        <ListGroup>
          <ListRow icon="log-out-outline" title={t('profile.signOut')} onPress={signOut} />
          <ListRow icon="trash-outline" title={t('profile.delete')} danger onPress={deleteAccount} />
        </ListGroup>
        <View style={{ height: space.xxl }} />
      </Screen>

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

/** Guests see a sign-in prompt here; everything else needs an account. */
export default function ProfileScreen() {
  const { session } = useAuth();
  const { t } = useTranslation();
  if (!session)
    return (
      <Screen>
        <GuestPrompt icon="person-circle-outline" title={t('explore.guestProfileTitle')} text={t('explore.guestProfileText')} />
      </Screen>
    );
  return <Profile />;
}
