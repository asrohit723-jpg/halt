import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Banner, Button, Field, LinkText, PillTabs } from '@/components/ui';
import i18n from '@/i18n';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/preview';
import { useApp } from '@/lib/store';
import { isConfigured, supabase } from '@/lib/supabase';
import { colors, MIN_TAP, space, type } from '@/lib/theme';

type Mode = 'signin' | 'signup';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_S = 60;

/**
 * Passwordless sign in and sign up: Supabase emails a one-time code, the app verifies it.
 * Sign in only works for an existing account; sign up creates one (name + accepted terms).
 */
export default function SignIn() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [clock, setClock] = useState(0);

  useEffect(() => {
    if (step !== 'code') return;
    const id = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, [step]);

  if (session) return <Redirect href="/" />;

  const wait = Math.max(0, RESEND_S - Math.floor(((clock || sentAt) - sentAt) / 1000));

  function explain(msg: string, status?: number) {
    if (status === 429 || /rate|security purposes|too many/i.test(msg)) return t('auth.tooMany');
    if (/signups? not allowed|user not found|otp_disabled/i.test(msg)) return t('auth.noAccount');
    if (/expired|invalid|token/i.test(msg)) return t('auth.badCode');
    return msg;
  }

  async function sendCode() {
    setError(null);
    if (!isConfigured) return setError(t('common.notConfigured'));
    const e = email.trim().toLowerCase();
    if (!EMAIL.test(e)) return setError(t('auth.badEmail'));
    if (mode === 'signup' && !name.trim()) return setError(t('auth.nameNeeded'));
    if (mode === 'signup' && !agree) return setError(t('auth.agreeNeeded'));
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: e,
        options:
          mode === 'signup'
            ? { shouldCreateUser: true, data: { name: name.trim(), terms_accepted: true, language: i18n.language } }
            : { shouldCreateUser: false },
      });
      if (err) return setError(explain(err.message, err.status));
      setEmail(e);
      setCode('');
      setStep('code');
      setSentAt(Date.now());
      setClock(Date.now());
    } catch (err: any) {
      setError(err?.message ?? t('common.offline'));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setError(null);
    const token = code.replace(/\D/g, '');
    if (token.length < 6) return setError(t('auth.badCode'));
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
      if (err) return setError(explain(err.message, err.status));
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
      <ScrollView contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space.sm }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="pause" size={20} color="#fff" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: '800', color: colors.accent, letterSpacing: -0.5 }}>halt</Text>
        </View>
        <Text style={[type.title, { marginTop: space.md, marginBottom: 4 }]}>{t('auth.welcome')}</Text>
        <Text style={[type.body, { color: colors.muted, marginBottom: space.lg }]}>{t('auth.tagline')}</Text>

        {!isConfigured ? <Banner text={t('common.notConfigured')} tone="warning" /> : null}

        {step === 'email' ? (
          <>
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
              <Field label={t('auth.name')} value={name} onChangeText={setName} autoComplete="name" textContentType="name" autoCapitalize="words" testID="name" />
            ) : null}
            <Field
              label={t('auth.email')}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              onSubmitEditing={sendCode}
              testID="email"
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
            <Button title={t('auth.sendCode')} icon="mail-outline" onPress={sendCode} loading={busy} testID="send-code" style={{ marginTop: space.md }} />
          </>
        ) : (
          <>
            <Banner tone="info" icon="mail-unread-outline" text={t('auth.codeSent', { email })} />
            <Field
              label={t('auth.code')}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 10))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              autoFocus
              maxLength={10}
              onSubmitEditing={verify}
              style={{ fontSize: 24, letterSpacing: 6, fontWeight: '700' }}
              testID="code"
            />
            {error ? <Banner text={error} tone="danger" /> : null}
            <Button title={t('auth.verify')} onPress={verify} loading={busy} testID="verify" style={{ marginTop: space.md }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.lg }}>
              <LinkText
                title={t('auth.changeEmail')}
                onPress={() => {
                  setStep('email');
                  setError(null);
                }}
              />
              {wait > 0 ? (
                <Text style={[type.small, { alignSelf: 'center' }]}>{t('auth.resendIn', { s: wait })}</Text>
              ) : (
                <LinkText title={t('auth.resend')} onPress={sendCode} />
              )}
            </View>
          </>
        )}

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
