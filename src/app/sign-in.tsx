import { ComponentRef, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Field, keyboardScrollProps, PillTabs } from '@/components/ui';
import i18n from '@/i18n';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/preview';
import { useApp } from '@/lib/store';
import { isConfigured, supabase } from '@/lib/supabase';
import { colors, MIN_TAP, space, type } from '@/lib/theme';

type Mode = 'signin' | 'signup';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD = 8;

/**
 * Email and password sign in / sign up. The project has email confirmation turned off,
 * so a new account is signed in straight away and no email is sent.
 */
export default function SignIn() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  if (session) return <Redirect href="/" />;

  async function submit() {
    Keyboard.dismiss();
    setError(null);
    if (!isConfigured) return setError(t('common.notConfigured'));
    const e = email.trim().toLowerCase();
    if (!EMAIL.test(e)) return setError(t('auth.badEmail'));
    if (mode === 'signup' && !name.trim()) return setError(t('auth.nameNeeded'));
    if (password.length < MIN_PASSWORD) return setError(t('auth.weakPassword'));
    if (mode === 'signup' && !agree) return setError(t('auth.agreeNeeded'));
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({ email: e, password });
        if (err) return setError(/invalid login|credentials/i.test(err.message) ? t('auth.badCredentials') : err.message);
        return router.replace('/');
      }
      const { data, error: err } = await supabase.auth.signUp({
        email: e,
        password,
        options: { data: { name: name.trim(), terms_accepted: true, language: i18n.language } },
      });
      if (err) return setError(/registered|exists/i.test(err.message) ? t('auth.exists') : err.message);
      // An email that already has an account comes back with no identities and no session.
      if (!data.session && (data.user?.identities?.length ?? 0) === 0) return setError(t('auth.exists'));
      if (!data.session) {
        const again = await supabase.auth.signInWithPassword({ email: e, password });
        if (again.error) return setError(again.error.message);
      }
      router.replace('/');
    } catch (err: any) {
      setError(err?.message ?? t('common.offline'));
    } finally {
      setBusy(false);
    }
  }

  function startPreview(m: 'traveller' | 'host') {
    useApp.getState().setMode(m);
    usePreview.getState().set(true);
    router.replace(m === 'host' ? '/(host)/today' : '/(traveller)/home');
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: space.lg, alignItems: 'center' }}>
        <Text style={[type.h3, { fontSize: 16 }]}>{t('auth.loginOrSignup')}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 520, alignSelf: 'center' }} {...keyboardScrollProps}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space.sm }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="pause" size={20} color="#fff" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: '800', color: colors.accent, letterSpacing: -0.5 }}>halt</Text>
        </View>
        <Text style={[type.title, { marginTop: space.md, marginBottom: 4 }]}>{t('auth.welcome')}</Text>
        <Text style={[type.body, { color: colors.muted, marginBottom: space.lg }]}>{t('auth.tagline')}</Text>

        {!isConfigured ? <Banner text={t('common.notConfigured')} tone="warning" /> : null}

        <PillTabs<Mode>
          items={[
            { key: 'signin', label: t('auth.signIn') },
            { key: 'signup', label: t('auth.signUp') },
          ]}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
        />
        <Text style={[type.small, { marginTop: space.sm, marginBottom: space.lg }]}>{mode === 'signin' ? t('auth.signInSub') : t('auth.signUpSub')}</Text>

        {mode === 'signup' ? (
          <Field
            label={t('auth.name')}
            value={name}
            onChangeText={setName}
            autoComplete="name"
            textContentType="name"
            autoCapitalize="words"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => emailRef.current?.focus()}
            testID="name"
          />
        ) : null}
        <Field
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType={mode === 'signin' ? 'username' : 'emailAddress'}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
          ref={emailRef}
          testID="email"
        />
        <Field
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          textContentType={mode === 'signin' ? 'password' : 'newPassword'}
          hint={mode === 'signup' ? t('auth.weakPassword') : undefined}
          returnKeyType={mode === 'signin' ? 'go' : 'done'}
          onSubmitEditing={mode === 'signin' ? submit : undefined}
          ref={passwordRef}
          testID="password"
        />

        {mode === 'signup' ? (
          <Pressable
            onPress={() => setAgree(!agree)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agree }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TAP, marginBottom: space.sm }}>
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
        ) : null}

        {error ? <Banner text={error} tone="danger" /> : null}
        <Button
          title={mode === 'signin' ? t('auth.signIn') : t('auth.signUp')}
          icon={mode === 'signin' ? 'log-in-outline' : 'person-add-outline'}
          onPress={submit}
          loading={busy}
          testID="submit"
          style={{ marginTop: space.md }}
        />

        {!isConfigured ? (
          <View style={{ gap: space.md, marginTop: space.xl }}>
            <Button variant="secondary" icon="eye-outline" title={t('preview.traveller')} onPress={() => startPreview('traveller')} testID="preview-traveller" />
            <Button variant="secondary" icon="storefront-outline" title={t('preview.host')} onPress={() => startPreview('host')} testID="preview-host" />
            <Text style={[type.tiny, { textAlign: 'center' }]}>{t('preview.note')}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
