// The website's top navigation bar (desktop-sized browser windows only; phones keep their tab bar).
// Travellers: Explore and Bookings. Hosts: Today, Scan, Earnings, My spot. Right side: hosting link,
// Halt Coins and the profile button, or Sign in / Sign up for guests.
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';

import HaltLogo from '@/components/HaltLogo';
import { CoinIcon } from '@/components/ui';
import { useAuth, useProfile } from '@/lib/auth';
import { SITE_MAX } from '@/lib/layout';
import { switchMode } from '@/lib/mode';
import { useWallet } from '@/lib/queries';
import { useRoles } from '@/lib/roles';
import { useApp } from '@/lib/store';
import { Text } from '@/lib/text';
import { colors, radius, space } from '@/lib/theme';

type Link = { label: string; href: Href; match: (p: string) => boolean; icon: keyof typeof Ionicons.glyphMap };

function NavLink({ l, active }: { l: Link; active: boolean }) {
  return (
    <Pressable
      onPress={() => router.navigate(l.href)}
      accessibilityRole="link"
      style={(s) => [styles.link, (s as { hovered?: boolean }).hovered && !active && { backgroundColor: colors.surface }]}>
      <Ionicons name={l.icon} size={18} color={active ? colors.accentBright : colors.text} />
      <Text style={[styles.linkText, active && { color: colors.accentBright }]}>{l.label}</Text>
      {active ? <View style={styles.underline} /> : null}
    </Pressable>
  );
}

export default function WebNav() {
  const { t } = useTranslation();
  const path = usePathname();
  const { session } = useAuth();
  const profile = useProfile();
  const wallet = useWallet();
  const roles = useRoles();
  const mode = useApp((s) => s.mode);
  const host = !!session && mode === 'host';
  const uid = session?.user.id;

  const links: Link[] = host
    ? [
        { label: t('tabs.today'), href: '/(host)/today', match: (p) => p === '/today' || p.startsWith('/host/'), icon: 'calendar-clear-outline' },
        { label: t('tabs.scan'), href: '/(host)/scan', match: (p) => p === '/scan', icon: 'scan-outline' },
        { label: t('tabs.earnings'), href: '/(host)/earnings', match: (p) => p === '/earnings', icon: 'bar-chart-outline' },
        { label: t('tabs.mySpot'), href: '/(host)/spot', match: (p) => p === '/spot', icon: 'storefront-outline' },
      ]
    : [
        { label: t('web.explore'), href: '/(traveller)/home', match: (p) => p === '/home' || p === '/' || p.startsWith('/spot/') || p === '/explore-map' || p.startsWith('/plan'), icon: 'search-outline' },
        { label: t('tabs.bookings'), href: '/(traveller)/bookings', match: (p) => p === '/bookings' || p.startsWith('/booking/') || p.startsWith('/reserve/'), icon: 'briefcase-outline' },
      ];
  const initial = (profile.data?.name ?? session?.user.email ?? '?').trim().charAt(0).toUpperCase();

  return (
    <View style={styles.bar}>
      <View style={styles.inner}>
        <Pressable onPress={() => router.navigate(host ? '/(host)/today' : '/(traveller)/home')} accessibilityRole="link" accessibilityLabel="Halt" style={styles.brand}>
          <HaltLogo size={34} />
          <Text style={styles.wordmark}>halt</Text>
        </Pressable>
        <View style={styles.links}>
          {links.map((l) => (
            <NavLink key={l.label} l={l} active={l.match(path)} />
          ))}
        </View>
        <View style={styles.right}>
          {!session ? (
            <>
              <Pressable onPress={() => router.push({ pathname: '/sign-in', params: { next: '/host/onboarding' } })} accessibilityRole="link" style={styles.textBtn}>
                <Text style={styles.textBtnLabel}>{t('web.listPlace')}</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/sign-in')} accessibilityRole="button" style={styles.signIn} testID="web-sign-in">
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('explore.signIn')}</Text>
              </Pressable>
            </>
          ) : (
            <>
              {host ? (
                <Pressable onPress={() => switchMode(uid, 'traveller')} accessibilityRole="button" style={styles.textBtn}>
                  <Text style={styles.textBtnLabel}>{t('profile.switchToTraveller')}</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => (roles.isHost ? switchMode(uid, 'host') : router.push('/host/onboarding'))}
                  accessibilityRole="button"
                  style={styles.textBtn}>
                  <Text style={styles.textBtnLabel}>{roles.isHost ? t('profile.switchToHost') : t('web.listPlace')}</Text>
                </Pressable>
              )}
              {!host && wallet.data ? (
                <Pressable onPress={() => router.push('/credits')} accessibilityRole="button" style={styles.coins}>
                  <CoinIcon size={16} />
                  <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{t('wallet.coins', { count: wallet.data.coins ?? 0 })}</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => router.navigate('/(traveller)/profile')} accessibilityRole="button" accessibilityLabel={t('tabs.profile')} style={styles.avatarBtn}>
                <Ionicons name="menu" size={18} color={colors.text} />
                <View style={styles.avatar}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{initial}</Text>
                </View>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.border, zIndex: 10 },
  inner: { width: '100%', maxWidth: SITE_MAX, alignSelf: 'center', height: 76, paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.xl },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmark: { fontSize: 26, lineHeight: 30, color: colors.accent, fontWeight: '800', letterSpacing: -0.8 },
  links: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: radius.pill },
  linkText: { fontSize: 15, fontWeight: '600', color: colors.text },
  underline: { position: 'absolute', left: 16, right: 16, bottom: -16, height: 2, backgroundColor: colors.accentBright, borderRadius: 1 },
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  textBtn: { height: 44, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center' },
  textBtnLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  signIn: { height: 44, paddingHorizontal: 22, borderRadius: radius.pill, backgroundColor: colors.accent, justifyContent: 'center' },
  coins: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surface },
  avatarBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingLeft: 14, paddingRight: 5, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
