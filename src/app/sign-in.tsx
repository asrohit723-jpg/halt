import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Banner, Body, Button, Field, Screen, Small, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { DEMO_MODE, isConfigured, supabase } from '@/lib/supabase';
import { colors, MIN_TAP, space } from '@/lib/theme';
import i18n from '@/i18n';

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
        // Email confirmation is expected to be off; sign in explicitly just in case.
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

  return (
    <Screen
      edges={['top', 'bottom']}
      footer={<Button title={t('auth.continue')} onPress={() => signInOrUp(email, password, agree)} loading={busy} testID="continue" />}>
      <View style={{ marginTop: space.xxl, marginBottom: space.xl }}>
        <Title style={{ fontSize: 44, color: colors.accent }}>{t('auth.title')}</Title>
        <Body muted>{t('auth.tagline')}</Body>
      </View>
      {!isConfigured ? <Banner text={t('common.notConfigured')} tone="warning" /> : null}
      <Field
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <Field
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        onSubmitEditing={() => signInOrUp(email, password, agree)}
      />
      <Pressable
        onPress={() => setAgree(!agree)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agree }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TAP }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: colors.accent,
            backgroundColor: agree ? colors.accent : colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {agree ? <Text style={{ color: colors.onAccent, fontWeight: '800' }}>✓</Text> : null}
        </View>
        <Text style={{ fontSize: 16, color: colors.text, flex: 1 }}>
          {t('auth.agree')}{' '}
          <Text style={{ color: colors.accent, fontWeight: '600' }} onPress={() => router.push('/legal/terms')}>
            {t('auth.terms')}
          </Text>{' '}
          {t('auth.and')}{' '}
          <Text style={{ color: colors.accent, fontWeight: '600' }} onPress={() => router.push('/legal/privacy')}>
            {t('auth.privacy')}
          </Text>
        </Text>
      </Pressable>
      {error ? <Banner text={error} tone="danger" /> : null}
      {DEMO_MODE ? (
        <View style={{ gap: space.sm, marginTop: space.xl }}>
          <Small>Demo</Small>
          <Button
            variant="secondary"
            title={t('auth.demoTraveller')}
            onPress={() => signInOrUp('anna@demo.halt.app', DEMO_PASSWORD, false)}
          />
          <Button
            variant="secondary"
            title={t('auth.demoHost')}
            onPress={() => signInOrUp('marina@demo.halt.app', DEMO_PASSWORD, false)}
          />
        </View>
      ) : null}
    </Screen>
  );
}
