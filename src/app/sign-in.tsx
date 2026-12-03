import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Banner, Button } from '@/components/ui';
import i18n from '@/i18n';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/preview';
import { useApp } from '@/lib/store';
import { DEMO_MODE, isConfigured, supabase } from '@/lib/supabase';
import { colors, MIN_TAP, radius, space, type } from '@/lib/theme';

const DEMO_PASSWORD = process.env.EXPO_PUBLIC_DEMO_PASSWORD ?? '';

export default function SignIn() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) return <Redirect href="/" />;

  async function signInOrUp(e: string, p: string, accepted: boolean) {
    setError(null);
    if (!isConfigured) return setError(t('common.notConfigured'));
    if (p.length < 8) return setError(t('auth.weakPassword'));
    setBusy(true);
    try {
      const si = await supabase.auth.signInWithPassword({ email: e.trim(), password: p });
      if (!si.error) return router.replace('/');
      if (!accepted) return setError(`${t('auth.badCredentials')} ${t('auth.agreeNeeded')}`);
      const su = await supabase.auth.signUp({
        email: e.trim(),
        password: p,
        options: { data: { terms_accepted: true, language: i18n.language } },
      });
      if (su.error) {
        setError(/registered|exists/i.test(su.error.message) ? t('auth.badCredentials') : su.error.message);
        return;
      }
      if (!su.data.session) {
        const again = await supabase.auth.signInWithPassword({ email: e.trim(), password: p });
        if (again.error) return setError(again.error.message);
      }
      router.replace('/');
    } catch (err: any) {
      setError(err?.message ?? t('common.offline'));
    } finally {
      setBusy(false);
    }
  }

  function startPreview(mode: 'traveller' | 'host') {
    useApp.getState().setMode(mode);
    usePreview.getState().set(true);
    router.replace(mode === 'host' ? '/(host)/today' : '/(traveller)/home');
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: space.lg, alignItems: 'center' }}>
        <Text style={[type.h3, { fontSize: 16 }]}>{t('auth.loginOrSignup')}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space.sm }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="pause" size={20} color="#fff" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: '800', color: colors.accent, letterSpacing: -0.5 }}>halt</Text>
        </View>
        <Text style={[type.title, { marginTop: space.md, marginBottom: 4 }]}>{t('auth.welcome')}</Text>
        <Text style={[type.body, { color: colors.muted, marginBottom: space.xl }]}>{t('auth.tagline')}</Text>

        {!isConfigured ? <Banner text={t('common.notConfigured')} tone="warning" /> : null}

        <View style={{ borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, overflow: 'hidden', marginTop: space.sm }}>
          <View style={{ paddingHorizontal: space.lg, paddingTop: 10, paddingBottom: 6 }}>
            <Text style={{ fontSize: 12, color: colors.muted }}>{t('auth.email')}</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              style={{ fontSize: 16, color: colors.text, paddingVertical: 4, outlineStyle: 'none' } as any}
            />
          </View>
          <View style={{ height: 1, backgroundColor: colors.borderStrong }} />
          <View style={{ paddingHorizontal: space.lg, paddingTop: 10, paddingBottom: 6 }}>
            <Text style={{ fontSize: 12, color: colors.muted }}>{t('auth.password')}</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              onSubmitEditing={() => signInOrUp(email, password, agree)}
              style={{ fontSize: 16, color: colors.text, paddingVertical: 4, outlineStyle: 'none' } as any}
            />
          </View>
        </View>

        <Pressable
          onPress={() => setAgree(!agree)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agree }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TAP, marginTop: space.md }}>
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              borderWidth: 1.5,
              borderColor: agree ? colors.ink : colors.borderStrong,
              backgroundColor: agree ? colors.ink : colors.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            {agree ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
          </View>
          <Text style={{ fontSize: 14, color: colors.text, flex: 1, lineHeight: 20 }}>
            {t('auth.agree')}{' '}
            <Text style={{ fontWeight: '600', textDecorationLine: 'underline' }} onPress={() => router.push('/legal/terms')}>
              {t('auth.terms')}
            </Text>{' '}
            {t('auth.and')}{' '}
            <Text style={{ fontWeight: '600', textDecorationLine: 'underline' }} onPress={() => router.push('/legal/privacy')}>
              {t('auth.privacy')}
            </Text>
          </Text>
        </Pressable>

        {error ? <Banner text={error} tone="danger" /> : null}
        <Button title={t('auth.continue')} onPress={() => signInOrUp(email, password, agree)} loading={busy} testID="continue" style={{ marginTop: space.md }} />

        {DEMO_MODE || !isConfigured ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.xl }}>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
              <Text style={{ fontSize: 12, color: colors.muted }}>{t('auth.or')}</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            </View>
            <View style={{ gap: space.md }}>
              {DEMO_MODE && isConfigured ? (
                <>
                  <Button variant="secondary" icon="person-outline" title={t('auth.demoTraveller')} onPress={() => signInOrUp('anna@demo.halt.app', DEMO_PASSWORD, false)} />
                  <Button variant="secondary" icon="storefront-outline" title={t('auth.demoHost')} onPress={() => signInOrUp('marina@demo.halt.app', DEMO_PASSWORD, false)} />
                </>
              ) : null}
              {!isConfigured ? (
                <>
                  <Button variant="secondary" icon="eye-outline" title={t('preview.traveller')} onPress={() => startPreview('traveller')} testID="preview-traveller" />
                  <Button variant="secondary" icon="storefront-outline" title={t('preview.host')} onPress={() => startPreview('host')} testID="preview-host" />
                  <Text style={[type.tiny, { textAlign: 'center' }]}>{t('preview.note')}</Text>
                </>
              ) : null}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
