import { ComponentRef, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/lib/text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import HaltLogo from '@/components/HaltLogo';
import { Banner, Button, Field, KeyboardRoom, keyboardScrollProps, Segmented, useAndroidFieldAboveKeyboard } from '@/components/ui';
import i18n, { LANGUAGES } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useWide } from '@/lib/layout';
import { useNow } from '@/lib/useNow';
import { usePreview } from '@/lib/preview';
import { useApp } from '@/lib/store';
import { isConfigured, supabase } from '@/lib/supabase';
import { colors, MIN_TAP, radius, shadow, space, type } from '@/lib/theme';

type Mode = 'signin' | 'signup';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD = 8;
const CODE_LEN = 6;
const RESEND_AFTER = 60_000;

/**
 * Email and password sign in / sign up. A new account is confirmed with a 6-digit code sent by email
 * (Supabase "Confirm email" on, with {{ .Token }} in the Confirm signup template). If confirmation is
 * off on the server, sign-up signs in straight away instead. Signing in to an account that was never
 * confirmed sends a fresh code and asks for it.
 * Layout: a maroon brand header (mark, tagline, three reasons) and a white card with the form.
 */
export default function SignIn() {
  const { t } = useTranslation();
  const { session } = useAuth();
  // Where to go after signing in (for example back to checkout); Home otherwise.
  const { next } = useLocalSearchParams<{ next?: string }>();
  const dest = (next && next.startsWith('/') ? next : '/') as '/';
  const insets = useSafeAreaInsets();
  // Website on a computer: brand panel on the left, the form on the right.
  const wide = useWide();
  // Coming from "List your place": start on sign-up as a host.
  const [mode, setMode] = useState<Mode>(next === '/host/onboarding' ? 'signup' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  // Sign up as a traveller (store bags) or a host (keep bags at your place).
  const [role, setRole] = useState<'traveller' | 'host'>(next === '/host/onboarding' ? 'host' : 'traveller');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Email code step: shown after sign-up (or a sign-in to an unconfirmed account).
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const now = useNow(1000);
  const [lang, setLang] = useState(i18n.language);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [formY, setFormY] = useState(0);
  useAndroidFieldAboveKeyboard(scroller);

  if (session) return <Redirect href={dest} />;

  // Typing: slide the brand header away so the tabs, email, password and the button all sit above the keyboard.
  function liftForm() {
    if (Platform.OS === 'android') return; // Android: useAndroidFieldAboveKeyboard scrolls the focused field into view
    setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, formY - insets.top - space.sm), animated: true }), Platform.OS === 'ios' ? 120 : 300);
  }

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
  }

  function nextLanguage() {
    const i = LANGUAGES.findIndex((l) => l.code === lang);
    const next = LANGUAGES[(i + 1) % LANGUAGES.length].code;
    i18n.changeLanguage(next);
    useApp.getState().setLanguage(next);
    setLang(next);
  }

  async function submit() {
    Keyboard.dismiss();
    setError(null);
    if (!isConfigured) return setError(t('common.notConfigured'));
    const e = email.trim().toLowerCase();
    if (mode === 'signup' && !name.trim()) return setError(t('auth.nameNeeded'));
    if (!EMAIL.test(e)) return setError(t('auth.badEmail'));
    if (password.length < MIN_PASSWORD) return setError(t('auth.weakPassword'));
    if (mode === 'signup' && !agree) return setError(t('auth.agreeNeeded'));
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: e,
          password,
        });
        if (err && /not confirmed/i.test(err.message)) {
          await supabase.auth.resend({ type: 'signup', email: e });
          return askForCode();
        }
        if (err) return setError(/invalid login|credentials/i.test(err.message) ? t('auth.badCredentials') : err.message);
        return router.replace(dest);
      }
      const { data, error: err } = await supabase.auth.signUp({
        email: e,
        password,
        options: {
          data: {
            name: name.trim(),
            role,
            terms_accepted: true,
            language: i18n.language,
          },
        },
      });
      if (err) return setError(/registered|exists/i.test(err.message) ? t('auth.exists') : err.message);
      // An email that already has an account comes back with no identities and no session.
      if (!data.session && (data.user?.identities?.length ?? 0) === 0) return setError(t('auth.exists'));
      // Confirmation on: the server emailed a code. Off: we already have a session.
      if (!data.session) return askForCode();
      afterSignUp();
    } catch (err: any) {
      setError(err?.message ?? t('common.offline'));
    } finally {
      setBusy(false);
    }
  }

  // New hosts go straight to adding their place; travellers to where they were heading.
  function afterSignUp() {
    if (role === 'host') {
      useApp.getState().setMode('host');
      return router.replace('/host/onboarding');
    }
    router.replace(dest);
  }

  function askForCode() {
    setCode('');
    setInfo(null);
    setError(null);
    setSentAt(Date.now());
    setStep('code');
  }

  async function verify(token = code) {
    if (token.length !== CODE_LEN || busy) return;
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    const e = email.trim().toLowerCase();
    try {
      let res = await supabase.auth.verifyOtp({ email: e, token, type: 'email' });
      if (res.error) res = await supabase.auth.verifyOtp({ email: e, token, type: 'signup' });
      if (res.error || !res.data.session) {
        setCode('');
        return setError(t('auth.codeWrong'));
      }
      afterSignUp();
    } catch (err: any) {
      setError(err?.message ?? t('common.offline'));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    let err: { message: string } | null = null;
    try {
      ({ error: err } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase() }));
    } catch (e: any) {
      err = { message: e?.message ?? t('common.offline') };
    }
    if (err) return setError(/rate|seconds|many/i.test(err.message) ? t('auth.codeWait') : err.message);
    setSentAt(Date.now());
    setCode('');
    setInfo(t('auth.codeSent'));
  }

  function startPreview(m: 'traveller' | 'host') {
    useApp.getState().setMode(m);
    usePreview.getState().set(true);
    router.replace(m === 'host' ? '/(host)/today' : '/(traveller)/home');
  }

  const langLabel = LANGUAGES.find((l) => l.code === lang)?.label ?? 'English';
  const reasons: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
    { icon: 'shield-checkmark', text: t('auth.why1') },
    { icon: 'time', text: t('auth.why2') },
    { icon: 'qr-code', text: t('auth.why3') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.accent }}>
      <ScrollView ref={scroller} contentContainerStyle={[{ flexGrow: 1 }, wide && { flexDirection: 'row' }]} {...keyboardScrollProps} showsVerticalScrollIndicator={false} style={{ backgroundColor: colors.accent }}>
        {/* Brand header */}
        <View
          style={{
            paddingTop: insets.top + space.md,
            paddingHorizontal: space.xl,
            paddingBottom: space.xxxl + space.lg,
            overflow: 'hidden',
            ...(wide ? { flex: 1, justifyContent: 'center', paddingHorizontal: 72, paddingTop: 48, paddingBottom: 72 } : null),
          }}>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 260,
              height: 260,
              borderRadius: 130,
              backgroundColor: 'rgba(255,255,255,0.08)',
              top: -80,
              right: -70,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 180,
              height: 180,
              borderRadius: 90,
              backgroundColor: 'rgba(255,255,255,0.06)',
              bottom: -40,
              left: -60,
            }}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <HaltLogo size={42} inverted />
              <Text
                style={{
                  fontSize: 30,
                  fontWeight: '800',
                  color: '#fff',
                  letterSpacing: -0.5,
                }}>
                halt
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
              }}>
              {
                <Pressable
                  onPress={() => (router.canGoBack() ? router.back() : router.replace('/(traveller)/home'))}
                  accessibilityRole="button"
                  hitSlop={8}
                  style={({ pressed }) => ({
                    paddingHorizontal: 12,
                    minHeight: 36,
                    justifyContent: 'center',
                    borderRadius: radius.pill,
                    backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.18)',
                  })}>
                  <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{t('explore.notNow')}</Text>
                </Pressable>
              }
              <Pressable
                onPress={nextLanguage}
                accessibilityRole="button"
                accessibilityLabel={t('profile.language')}
                hitSlop={8}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 12,
                  minHeight: 36,
                  borderRadius: radius.pill,
                  backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.18)',
                })}>
                <Ionicons name="language" size={16} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '600', fontSize: 14 }}>{langLabel}</Text>
              </Pressable>
            </View>
          </View>
          <Text
            style={{
              color: '#fff',
              fontSize: 30,
              lineHeight: 36,
              fontWeight: '800',
              letterSpacing: -0.5,
              marginTop: space.xl,
              ...(wide ? { fontSize: 48, lineHeight: 54, letterSpacing: -1.2, marginTop: 64, maxWidth: 520 } : null),
            }}>
            {t('auth.tagline')}
          </Text>
          <View
            style={{
              gap: 10,
              marginTop: space.lg,
              display: !wide && (mode === 'signup' || step === 'code') ? 'none' : 'flex',
              ...(wide ? { gap: 16, marginTop: space.xl } : null),
            }}>
            {reasons.map((r) => (
              <View key={r.icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: 'rgba(255,255,255,0.2)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Ionicons name={r.icon} size={15} color="#fff" />
                </View>
                <Text
                  style={{
                    color: '#fff',
                    fontSize: 15,
                    fontWeight: '500',
                    flex: 1,
                    opacity: 0.95,
                  }}>
                  {r.text}
                </Text>
              </View>
            ))}
          </View>
          {wide ? <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 15, marginTop: 48 }}>{t('web.appToo')}</Text> : null}
        </View>

        {/* Form card */}
        <View
          onLayout={(e) => setFormY(e.nativeEvent.layout.y)}
          style={[
            {
              flexGrow: 1,
              backgroundColor: colors.bg,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              marginTop: -space.xxl,
              paddingHorizontal: space.xl,
              paddingTop: space.xl,
              paddingBottom: insets.bottom + space.xl,
            },
            shadow,
            wide && { flex: 1, marginTop: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0, justifyContent: 'center', paddingHorizontal: 72 },
          ]}>
          {step === 'code' ? (
            <CodeStep
              email={email.trim().toLowerCase()}
              code={code}
              onChange={(v) => {
                setCode(v);
                setError(null);
                if (v.length === CODE_LEN) verify(v);
              }}
              onVerify={() => verify()}
              onFocus={liftForm}
              onResend={resend}
              waitS={Math.max(0, Math.ceil((sentAt + RESEND_AFTER - now) / 1000))}
              onBack={() => {
                setStep('form');
                setError(null);
              }}
              busy={busy}
              error={error}
              info={info}
            />
          ) : (
            <View style={{ width: '100%', maxWidth: wide ? 440 : 520, alignSelf: 'center' }}>
              <Segmented<Mode>
                items={[
                  { key: 'signin', label: t('auth.signIn') },
                  { key: 'signup', label: t('auth.signUp') },
                ]}
                value={mode}
                onChange={switchMode}
              />
              <Text style={[type.title, { marginTop: space.xl }]}>{mode === 'signin' ? t('auth.welcomeBack') : t('auth.createAccount')}</Text>
              <Text style={[type.small, { marginTop: 4, marginBottom: space.xl }]}>{mode === 'signin' ? t('auth.signInSub') : t('auth.signUpSub')}</Text>

              {!isConfigured ? <Banner text={t('common.notConfigured')} tone="warning" /> : null}

              {mode === 'signup' ? (
                <View style={{ marginBottom: space.lg }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: space.sm }}>{t('auth.roleTitle')}</Text>
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    {(
                      [
                        { key: 'traveller', icon: 'briefcase', title: t('auth.roleTraveller'), sub: t('auth.roleTravellerSub') },
                        { key: 'host', icon: 'storefront', title: t('auth.roleHost'), sub: t('auth.roleHostSub') },
                      ] as const
                    ).map((r) => {
                      const on = role === r.key;
                      return (
                        <Pressable
                          key={r.key}
                          onPress={() => setRole(r.key)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          testID={`role-${r.key}`}
                          style={{
                            flex: 1,
                            gap: 6,
                            padding: space.md,
                            borderRadius: radius.md,
                            borderWidth: on ? 2 : 1,
                            borderColor: on ? colors.accent : colors.border,
                            backgroundColor: on ? colors.accentSoft : colors.bg,
                          }}>
                          <Ionicons name={r.icon} size={22} color={on ? colors.accent : colors.text} />
                          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{r.title}</Text>
                          <Text style={{ fontSize: 13, color: colors.muted }}>{r.sub}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
              {mode === 'signup' ? (
                <Field
                  label={t('auth.name')}
                  icon="person-outline"
                  placeholder={t('auth.namePlaceholder')}
                  value={name}
                  onChangeText={setName}
                  autoComplete="name"
                  textContentType="name"
                  autoCapitalize="words"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => emailRef.current?.focus()}
                  onFocus={liftForm}
                  testID="name"
                />
              ) : null}
              <Field
                label={t('auth.email')}
                icon="mail-outline"
                placeholder={t('auth.emailPlaceholder')}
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
                onFocus={liftForm}
                testID="email"
              />
              <Field
                label={t('auth.password')}
                icon="lock-closed-outline"
                placeholder={mode === 'signup' ? t('auth.passwordPlaceholder') : '••••••••'}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPw}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                textContentType={mode === 'signin' ? 'password' : 'newPassword'}
                returnKeyType={mode === 'signin' ? 'go' : 'done'}
                onSubmitEditing={mode === 'signin' ? submit : undefined}
                ref={passwordRef}
                onFocus={liftForm}
                testID="password"
                right={
                  <Pressable
                    onPress={() => setShowPw(!showPw)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={showPw ? t('auth.hidePassword') : t('auth.showPassword')}>
                    <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
                  </Pressable>
                }
              />

              {mode === 'signup' ? (
                <Pressable
                  onPress={() => setAgree(!agree)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: agree }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    minHeight: MIN_TAP,
                    marginBottom: space.sm,
                  }}>
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      borderWidth: 1.5,
                      borderColor: agree ? colors.accent : colors.borderStrong,
                      backgroundColor: agree ? colors.accent : colors.bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    {agree ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
                  </View>
                  <Text
                    style={{
                      fontSize: 14,
                      color: colors.text,
                      flex: 1,
                      lineHeight: 20,
                    }}>
                    {t('auth.agree')}{' '}
                    <Text style={{ fontWeight: '700', color: colors.accent }} onPress={() => router.push('/legal/terms')}>
                      {t('auth.terms')}
                    </Text>{' '}
                    {t('auth.and')}{' '}
                    <Text style={{ fontWeight: '700', color: colors.accent }} onPress={() => router.push('/legal/privacy')}>
                      {t('auth.privacy')}
                    </Text>
                  </Text>
                </Pressable>
              ) : null}

              {error ? <Banner text={error} tone="danger" /> : null}
              <Button
                title={mode === 'signin' ? t('auth.signIn') : t('auth.createAccountCta')}
                onPress={submit}
                loading={busy}
                testID="submit"
                style={{ marginTop: space.md, borderRadius: radius.md }}
              />

              <Pressable
                onPress={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
                accessibilityRole="button"
                style={{
                  minHeight: MIN_TAP,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: space.sm,
                }}>
                <Text style={{ fontSize: 15, color: colors.muted }}>
                  {mode === 'signin' ? t('auth.newHere') : t('auth.haveAccount')}{' '}
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>{mode === 'signin' ? t('auth.createAccountCta') : t('auth.signIn')}</Text>
                </Text>
              </Pressable>

              {/* Sample-data preview: offered before Supabase is configured, and in development builds for UI review. */}
              {!isConfigured || __DEV__ ? (
                <View style={{ gap: space.md, marginTop: space.lg }}>
                  <Button variant="secondary" icon="eye-outline" title={t('preview.traveller')} onPress={() => startPreview('traveller')} testID="preview-traveller" />
                  <Button variant="secondary" icon="storefront-outline" title={t('preview.host')} onPress={() => startPreview('host')} testID="preview-host" />
                  <Text style={[type.tiny, { textAlign: 'center' }]}>{t('preview.note')}</Text>
                </View>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>
      <KeyboardRoom />
      {/* Keeps the clock readable when the form scrolls under it. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: insets.top,
          backgroundColor: colors.accent,
        }}
      />
    </View>
  );
}

/** "Check your email": six boxes over one hidden field (so paste and iOS code autofill work), resend, and back. */
function CodeStep({
  email,
  code,
  onChange,
  onVerify,
  onFocus,
  onResend,
  waitS,
  onBack,
  busy,
  error,
  info,
}: {
  email: string;
  code: string;
  onChange: (v: string) => void;
  onVerify: () => void;
  onFocus: () => void;
  onResend: () => void;
  waitS: number;
  onBack: () => void;
  busy: boolean;
  error: string | null;
  info: string | null;
}) {
  const { t } = useTranslation();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(true);
  return (
    <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: MIN_TAP, alignSelf: 'flex-start' }}>
        <Ionicons name="chevron-back" size={20} color={colors.text} />
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{t('auth.changeEmail')}</Text>
      </Pressable>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginTop: space.lg }}>
        <Ionicons name="mail-unread" size={30} color={colors.accent} />
      </View>
      <Text style={[type.title, { marginTop: space.lg }]}>{t('auth.codeTitle')}</Text>
      <Text style={[type.body, { color: colors.muted, marginTop: 6 }]}>
        {t('auth.codeSub', { count: CODE_LEN })} <Text style={{ fontWeight: '700', color: colors.text }}>{email}</Text>
      </Text>

      <Pressable
        onPress={() => input.current?.focus()}
        accessibilityLabel={t('auth.codeTitle')}
        style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xl, marginBottom: space.lg }}>
        {Array.from({ length: CODE_LEN }, (_, i) => {
          const active = focused && (i === code.length || (i === CODE_LEN - 1 && code.length === CODE_LEN));
          return (
            <View
              key={i}
              style={{
                flex: 1,
                height: 58,
                borderRadius: radius.md,
                borderWidth: active ? 2 : 1,
                borderColor: error ? colors.danger : active ? colors.ink : colors.border,
                backgroundColor: code[i] ? colors.bg : colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text style={{ fontSize: 26, fontWeight: '700', color: colors.text }}>{code[i] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={code}
          onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, CODE_LEN))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          maxLength={CODE_LEN}
          onFocus={() => {
            setFocused(true);
            onFocus();
          }}
          onBlur={() => setFocused(false)}
          caretHidden
          testID="otp"
          style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.02, color: 'transparent' }}
        />
      </Pressable>

      {error ? <Banner text={error} tone="danger" /> : null}
      {info ? <Banner text={info} tone="success" /> : null}
      <Button
        title={t('auth.verify')}
        onPress={onVerify}
        loading={busy}
        disabled={code.length !== CODE_LEN}
        testID="verify"
        style={{ marginTop: space.sm, borderRadius: radius.md }}
      />
      <Pressable
        onPress={onResend}
        disabled={waitS > 0}
        accessibilityRole="button"
        style={{ minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center', marginTop: space.sm }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: waitS > 0 ? colors.faint : colors.accent }}>{waitS > 0 ? t('auth.resendIn', { s: waitS }) : t('auth.resend')}</Text>
      </Pressable>
      <Text style={[type.tiny, { textAlign: 'center', marginTop: space.xs }]}>{t('auth.codeSpam')}</Text>
    </View>
  );
}
