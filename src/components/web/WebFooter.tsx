// The website's footer (desktop-sized browser windows only): what Halt is, links for travellers and
// hosts, and the legal pages.
import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';

import HaltLogo from '@/components/HaltLogo';
import { SITE_MAX } from '@/lib/layout';
import { Text } from '@/lib/text';
import { colors, space } from '@/lib/theme';

function FLink({ label, href }: { label: string; href: Href }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="link">
      {(s) => <Text style={[styles.link, (s as { hovered?: boolean }).hovered && { textDecorationLine: 'underline' }]}>{label}</Text>}
    </Pressable>
  );
}

export default function WebFooter() {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap}>
      <View style={styles.inner}>
        <View style={[styles.col, { flex: 1.4 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <HaltLogo size={30} />
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.accent, letterSpacing: -0.6 }}>halt</Text>
          </View>
          <Text style={styles.blurb}>{t('web.footerBlurb')}</Text>
        </View>
        <View style={styles.col}>
          <Text style={styles.head}>{t('web.travellers')}</Text>
          <FLink label={t('web.explore')} href="/(traveller)/home" />
          <FLink label={t('web.planTrip')} href="/plan/new" />
          <FLink label={t('tabs.bookings')} href="/(traveller)/bookings" />
        </View>
        <View style={styles.col}>
          <Text style={styles.head}>{t('web.hosts')}</Text>
          <FLink label={t('web.listPlace')} href="/host/onboarding" />
          <FLink label={t('web.teams')} href="/teams" />
        </View>
        <View style={styles.col}>
          <Text style={styles.head}>{t('profile.legal')}</Text>
          <FLink label={t('profile.terms')} href="/legal/terms" />
          <FLink label={t('profile.privacy')} href="/legal/privacy" />
        </View>
      </View>
      <View style={[styles.inner, styles.bottom]}>
        <Text style={styles.small}>© {new Date().getFullYear()} Halt · {t('web.testMode')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, marginTop: space.xxxl },
  inner: { width: '100%', maxWidth: SITE_MAX, alignSelf: 'center', paddingHorizontal: space.xl, flexDirection: 'row', gap: space.xxl, paddingTop: space.xxl },
  col: { flex: 1, gap: 10 },
  head: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 4 },
  link: { fontSize: 15, color: colors.muted },
  blurb: { fontSize: 15, lineHeight: 22, color: colors.muted, maxWidth: 340, marginTop: space.sm },
  bottom: { paddingTop: space.lg, paddingBottom: space.xl, marginTop: space.xl, borderTopWidth: 1, borderTopColor: colors.border },
  small: { fontSize: 13, color: colors.muted },
});
