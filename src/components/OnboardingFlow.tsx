import React, { useMemo, useState } from 'react';
import { COUNTRIES, type CountryOption, formatPhoneDisplay, normalizePhoneE164 } from '../data/countries';
import type { GojiraUser } from '../types/gojira';
import {
  loginWithPassword,
  registerWithPassword,
  sendMagicCode,
  upsertUserInDirectory,
  verifyMagicCode,
  saveSession,
  type StoredSession,
} from '../services/gojiraApi';
import {
  isMachApkRuntime,
  linkBiometricCredentials,
  requestBatteryOptimizationExemption,
  startPersistentBackgroundService,
  subscribePersistentNotify,
  triggerHaptic,
  unlockWithNativeBiometrics,
} from '../services/machBridge';

interface OnboardingFlowProps {
  hasBiometricVault: boolean;
  onAuthenticated: (session: StoredSession) => void;
  onShowToast: (msg: string) => void;
}

type Step = 'biometric_unlock' | 'name' | 'phone' | 'auth' | 'device_setup';

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  hasBiometricVault,
  onAuthenticated,
  onShowToast,
}) => {
  const isApk = isMachApkRuntime();
  const [step, setStep] = useState<Step>(hasBiometricVault ? 'biometric_unlock' : 'name');

  // Step 1: Name
  const [name, setName] = useState('');
  const [bio, setBio] = useState('Available on GoJiRa');

  // Step 2: Phone & Country Code
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(COUNTRIES[0]);
  const [phoneInput, setPhoneInput] = useState('');
  const [countrySheetOpen, setCountrySheetOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState('');

  // Step 3: Auth (Email/Password OR Levity Magic Code)
  const [authTab, setAuthTab] = useState<'password' | 'magic'>('password');
  const [isSignInMode, setIsSignInMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [magicSent, setMagicSent] = useState(false);
  const [magicCode, setMagicCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Step 4: Biometrics & Device Setup
  const [pendingSession, setPendingSession] = useState<StoredSession | null>(null);
  const [biometricBound, setBiometricBound] = useState(false);
  const [notifyDone, setNotifyDone] = useState(false);
  const [notifySubId, setNotifySubId] = useState('');
  const [batteryDone, setBatteryDone] = useState(false);
  const [busySetupKey, setBusySetupKey] = useState<string | null>(null);

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.iso.toLowerCase().includes(q)
    );
  }, [countryQuery]);

  const normalizedPhone = useMemo(
    () => normalizePhoneE164(phoneInput, selectedCountry.dialCode),
    [phoneInput, selectedCountry]
  );

  const handleBiometricUnlock = async () => {
    setSubmitting(true);
    setErrorMsg('');
    triggerHaptic('light');
    const res = await unlockWithNativeBiometrics();
    setSubmitting(false);
    if (res.ok && res.token && res.user) {
      const userObj: GojiraUser = res.user;
      const sess: StoredSession = { token: res.token, user: userObj };
      saveSession(sess);
      triggerHaptic('medium');
      onAuthenticated(sess);
    } else {
      setErrorMsg(res.error || 'Biometric verification failed. Use your email instead.');
    }
  };

  const handleStep1Continue = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setErrorMsg('Please enter your name to continue.');
      return;
    }
    setErrorMsg('');
    triggerHaptic('light');
    setStep('phone');
  };

  const handleStep2Continue = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7) {
      setErrorMsg('Enter a valid mobile number so contacts can find you.');
      return;
    }
    setErrorMsg('');
    triggerHaptic('light');
    setStep('auth');
  };

  const handleSendMagic = async () => {
    if (!email.includes('@')) {
      setErrorMsg('Enter a valid email address for your Levity magic code.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await sendMagicCode(email);
      setMagicSent(true);
      onShowToast(res.message);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send magic code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      let sess: StoredSession;
      if (authTab === 'magic') {
        if (!magicSent) {
          await sendMagicCode(email);
          setMagicSent(true);
          setSubmitting(false);
          onShowToast('Magic code sent! Check your email inbox.');
          return;
        }
        if (magicCode.trim().length < 4) {
          setErrorMsg('Enter the verification code sent to your email.');
          setSubmitting(false);
          return;
        }
        sess = await verifyMagicCode({
          email,
          code: magicCode,
          name: name.trim() || email.split('@')[0],
          phoneInput,
          countryIso: selectedCountry.iso,
          dialCode: selectedCountry.dialCode,
        });
      } else {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }
        if (isSignInMode) {
          sess = await loginWithPassword({
            email,
            password,
            fallbackProfile: name.trim()
              ? {
                  name: name.trim(),
                  phoneInput,
                  countryIso: selectedCountry.iso,
                  dialCode: selectedCountry.dialCode,
                }
              : undefined,
          });
        } else {
          sess = await registerWithPassword({
            name: name.trim() || email.split('@')[0],
            phoneInput,
            countryIso: selectedCountry.iso,
            dialCode: selectedCountry.dialCode,
            email,
            password,
          });
        }
      }

      if (bio.trim()) {
        sess.user.bio = bio.trim();
        await upsertUserInDirectory(sess.user);
        saveSession(sess);
      }

      triggerHaptic('medium');
      setPendingSession(sess);
      setStep('device_setup');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed. Check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBindBiometrics = async () => {
    if (!pendingSession) return;
    setBusySetupKey('bio');
    const res = await linkBiometricCredentials({
      email: pendingSession.user.email,
      password: password || undefined,
      token: pendingSession.token,
      user: pendingSession.user,
    });
    setBusySetupKey(null);
    if (res.ok) {
      const updatedUser = { ...pendingSession.user, biometricBound: true };
      const updated = { ...pendingSession, user: updatedUser };
      setPendingSession(updated);
      saveSession(updated);
      await upsertUserInDirectory(updatedUser);
      setBiometricBound(true);
      onShowToast(
        isApk
          ? 'Biometric unlock bound to this device'
          : 'Quick device unlock enabled for this browser'
      );
    } else {
      onShowToast(res.error || 'Biometric enrollment canceled');
    }
  };

  const handleEnableNotifications = async () => {
    if (!pendingSession) return;
    setBusySetupKey('notify');
    const snap = await subscribePersistentNotify(pendingSession.user, true);
    setBusySetupKey(null);
    setNotifyDone(snap.subscribed);
    setNotifySubId(snap.subscriptionId);
    const updatedUser = {
      ...pendingSession.user,
      notifyDeviceId: snap.subscriptionId,
      notifySubscribed: snap.subscribed,
    };
    const updated = { ...pendingSession, user: updatedUser };
    setPendingSession(updated);
    saveSession(updated);
    await upsertUserInDirectory(updatedUser);
    onShowToast(
      snap.subscribed
        ? `Push subscribed (${snap.subscriptionId.slice(0, 14)}...)`
        : 'Notification permission is required for push alerts'
    );
  };

  const handleEnableBatteryExemption = async () => {
    if (!isApk) {
      onShowToast('Battery optimization exemption applies on the Android APK');
      return;
    }
    setBusySetupKey('battery');
    const exempt = await requestBatteryOptimizationExemption();
    await startPersistentBackgroundService();
    setBusySetupKey(null);
    setBatteryDone(exempt);
    onShowToast(
      exempt
        ? 'Unrestricted background sync active'
        : 'Confirm unrestricted battery access in Android Settings'
    );
  };

  const handleFinishSetup = () => {
    if (!pendingSession) return;
    triggerHaptic('light');
    onAuthenticated(pendingSession);
  };

  const stepIndex =
    step === 'name' ? 1 : step === 'phone' ? 2 : step === 'auth' ? 3 : step === 'device_setup' ? 4 : 0;

  return (
    <div id="app-shell">
      <div className="flex-1 flex flex-col bg-[#fbf1ef] pt-draw-under">
        {/* Flat Material You Top Bar */}
        <header className="px-5 pt-3 pb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 select-none">
            <span className="text-[22px] font-medium tracking-tight font-outfit">
              <span style={{ color: '#4285F4' }}>G</span>
              <span style={{ color: '#EA4335' }}>o</span>
              <span style={{ color: '#FBBC05' }}>J</span>
              <span style={{ color: '#4285F4' }}>i</span>
              <span style={{ color: '#34A853' }}>R</span>
              <span style={{ color: '#EA4335' }}>a</span>
            </span>
            <span className="text-[19px] font-normal text-[#473c3b] font-outfit">Setup</span>
          </div>

          {stepIndex > 0 && (
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((idx) => (
                <span
                  key={idx}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    idx === stepIndex
                      ? 'w-6 bg-[#8f4a43]'
                      : idx < stepIndex
                        ? 'w-2.5 bg-[#2c7a47]'
                        : 'w-2 bg-[#e2cfcc]'
                  }`}
                />
              ))}
            </div>
          )}
        </header>

        {/* Rounded Inner Sheet matching Google Messages container */}
        <main className="flex-1 bg-[#fffaf9] rounded-t-[30px] px-6 pt-7 pb-8 overflow-y-auto flex flex-col justify-between shadow-2xs">
          {step === 'biometric_unlock' && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-2">
              <div className="w-20 h-20 rounded-full bg-[#fadad6] text-[#8f4a43] flex items-center justify-center mb-5 shadow-xs">
                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
                  <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
                  <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
                  <path d="M2 12a10 10 0 0 1 18-6" />
                  <path d="M2 16h.01" />
                  <path d="M21.8 16c.2-2 .131-5.354 0-6" />
                  <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
                  <path d="M8.65 22c.21-.66.45-1.32.57-2" />
                  <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
                </svg>
              </div>
              <h1 className="text-[24px] font-semibold text-[#201a19] font-outfit">
                Unlock GoJiRa
              </h1>
              <p className="text-[14px] text-[#534341] mt-2 leading-relaxed max-w-[290px]">
                Your Levity session is bound to hardware biometrics on this device.
              </p>

              {errorMsg && (
                <div className="mt-4 px-4 py-2.5 rounded-2xl bg-[#fde7e4] text-[#8f4a43] text-[13px] font-medium">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={handleBiometricUnlock}
                disabled={submitting}
                className="w-full max-w-[320px] mt-7 py-3.5 rounded-full bg-[#8f4a43] text-white font-medium text-[15px] flex items-center justify-center gap-2 active:scale-98 transition-transform"
              >
                {submitting && <span className="btn-spinner" />}
                <span>Verify Fingerprint / Face</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSignInMode(true);
                  setStep('auth');
                }}
                className="mt-4 px-4 py-2 text-[14px] font-medium text-[#8f4a43] active:opacity-70"
              >
                Sign in with email or magic code
              </button>
            </div>
          )}

          {step === 'name' && (
            <form onSubmit={handleStep1Continue} className="flex-1 flex flex-col justify-between">
              <div>
                <div className="w-16 h-16 rounded-2xl bg-[#fadad6] text-[#8f4a43] flex items-center justify-center mb-5">
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v2h20v-2c0-3.33-6.67-5-10-5z" />
                  </svg>
                </div>
                <h1 className="text-[25px] font-semibold text-[#201a19] font-outfit leading-tight">
                  Welcome to GoJiRa
                </h1>
                <p className="text-[14px] text-[#534341] mt-2 leading-relaxed">
                  Enter your display name so friends in your contacts recognize you right away.
                </p>

                <div className="mt-7 space-y-4">
                  <div>
                    <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-1.5 px-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Chinedu Okafor"
                      autoFocus
                      className="w-full px-4 py-3.5 rounded-2xl bg-[#f6ebe9] text-[#201a19] placeholder-[#8b7775] outline-none text-[16px] focus:ring-2 focus:ring-[#8f4a43]/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-1.5 px-1">
                      Status line (optional)
                    </label>
                    <input
                      type="text"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Available on GoJiRa"
                      className="w-full px-4 py-3 rounded-2xl bg-[#f6ebe9] text-[#201a19] placeholder-[#8b7775] outline-none text-[14.5px]"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p className="mt-3 text-[13px] font-medium text-[#8f4a43] px-1">{errorMsg}</p>
                )}
              </div>

              <div className="pt-6 space-y-3">
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-full bg-[#8f4a43] text-white font-medium text-[15.5px] active:scale-98 transition-transform shadow-xs"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSignInMode(true);
                    setStep('auth');
                  }}
                  className="w-full py-2.5 text-[13.5px] font-medium text-[#8f4a43]"
                >
                  Already have a GoJiRa account? Sign in
                </button>
              </div>
            </form>
          )}

          {step === 'phone' && (
            <form onSubmit={handleStep2Continue} className="flex-1 flex flex-col justify-between">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setStep('name');
                  }}
                  className="w-9 h-9 -ml-2 mb-3 rounded-full flex items-center justify-center text-[#534341] hover:bg-[#f2e5e3]"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </button>

                <h1 className="text-[24px] font-semibold text-[#201a19] font-outfit">
                  Enter your mobile number
                </h1>
                <p className="text-[14px] text-[#534341] mt-2 leading-relaxed">
                  Your number connects you automatically with contacts already using GoJiRa.
                </p>

                <div className="mt-7 space-y-3">
                  <button
                    type="button"
                    onClick={() => setCountrySheetOpen(true)}
                    className="w-full px-4 py-3.5 rounded-2xl bg-[#f6ebe9] flex items-center justify-between text-left active:scale-98 transition-transform"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-[22px]">{selectedCountry.flag}</span>
                      <div>
                        <div className="text-[15px] font-medium text-[#201a19]">
                          {selectedCountry.name}
                        </div>
                        <div className="text-[12px] text-[#786664]">
                          Country code {selectedCountry.dialCode}
                        </div>
                      </div>
                    </div>
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#534341"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  <div className="flex items-center gap-2.5">
                    <div className="px-4 py-3.5 rounded-2xl bg-[#f6ebe9] text-[16px] font-semibold text-[#201a19] shrink-0">
                      {selectedCountry.dialCode}
                    </div>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder={selectedCountry.sample}
                      autoFocus
                      className="flex-1 min-w-0 px-4 py-3.5 rounded-2xl bg-[#f6ebe9] text-[#201a19] placeholder-[#8b7775] outline-none text-[16px] focus:ring-2 focus:ring-[#8f4a43]/30"
                    />
                  </div>

                  {normalizedPhone && (
                    <div className="px-3 py-2 rounded-xl bg-[#edf4ee] text-[#2c7a47] text-[12.5px] font-medium flex items-center justify-between">
                      <span>E.164 Directory ID</span>
                      <span>{formatPhoneDisplay(phoneInput, selectedCountry.dialCode)}</span>
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <p className="mt-3 text-[13px] font-medium text-[#8f4a43] px-1">{errorMsg}</p>
                )}
              </div>

              <div className="pt-6">
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-full bg-[#8f4a43] text-white font-medium text-[15.5px] active:scale-98 transition-transform shadow-xs"
                >
                  Continue
                </button>
              </div>
            </form>
          )}

          {step === 'auth' && (
            <form onSubmit={handleAuthSubmit} className="flex-1 flex flex-col justify-between">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setStep(name.trim() ? 'phone' : 'name');
                  }}
                  className="w-9 h-9 -ml-2 mb-3 rounded-full flex items-center justify-center text-[#534341] hover:bg-[#f2e5e3]"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </button>

                <h1 className="text-[24px] font-semibold text-[#201a19] font-outfit">
                  {isSignInMode ? 'Sign in to GoJiRa' : 'Secure your Levity ID'}
                </h1>
                <p className="text-[14px] text-[#534341] mt-1.5 leading-relaxed">
                  {authTab === 'password'
                    ? 'Create your account or sign in with email & password.'
                    : 'Receive a passwordless 6-digit Levity magic code by email.'}
                </p>

                {/* Flat Material You Segmented Pill */}
                <div className="mt-5 p-1 rounded-full bg-[#f6ebe9] flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('password');
                      setErrorMsg('');
                    }}
                    className={`flex-1 py-2.5 rounded-full text-[13.5px] font-medium transition-all ${
                      authTab === 'password'
                        ? 'bg-[#fadad6] text-[#2c1513] shadow-2xs'
                        : 'text-[#534341]'
                    }`}
                  >
                    Email & Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('magic');
                      setErrorMsg('');
                    }}
                    className={`flex-1 py-2.5 rounded-full text-[13.5px] font-medium transition-all ${
                      authTab === 'magic'
                        ? 'bg-[#fadad6] text-[#2c1513] shadow-2xs'
                        : 'text-[#534341]'
                    }`}
                  >
                    Levity Magic Code
                  </button>
                </div>

                <div className="mt-5 space-y-3.5">
                  <div>
                    <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-1.5 px-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoFocus
                      className="w-full px-4 py-3.5 rounded-2xl bg-[#f6ebe9] text-[#201a19] placeholder-[#8b7775] outline-none text-[15.5px]"
                    />
                  </div>

                  {authTab === 'password' ? (
                    <div>
                      <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-1.5 px-1">
                        Password
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#f6ebe9] text-[#201a19] placeholder-[#8b7775] outline-none text-[15.5px]"
                      />
                    </div>
                  ) : (
                    <div>
                      {magicSent && (
                        <div>
                          <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#786664] mb-1.5 px-1">
                            6-Digit Magic Code
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={8}
                            value={magicCode}
                            onChange={(e) => setMagicCode(e.target.value)}
                            placeholder="123456"
                            className="w-full px-4 py-3.5 rounded-2xl bg-[#f6ebe9] text-[#201a19] tracking-widest font-semibold outline-none text-[18px]"
                          />
                        </div>
                      )}
                      {magicSent && (
                        <button
                          type="button"
                          onClick={handleSendMagic}
                          disabled={submitting}
                          className="mt-2 text-[12.5px] font-medium text-[#8f4a43] px-1"
                        >
                          Resend magic code
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <div className="mt-4 px-4 py-2.5 rounded-2xl bg-[#fde7e4] text-[#8f4a43] text-[13px] font-medium">
                    {errorMsg}
                  </div>
                )}
              </div>

              <div className="pt-6 space-y-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-full bg-[#8f4a43] text-white font-medium text-[15.5px] flex items-center justify-center gap-2 active:scale-98 transition-transform shadow-xs"
                >
                  {submitting && <span className="btn-spinner" />}
                  <span>
                    {authTab === 'magic'
                      ? magicSent
                        ? 'Verify Magic Code'
                        : 'Send Levity Magic Code'
                      : isSignInMode
                        ? 'Sign In'
                        : 'Create Account'}
                  </span>
                </button>

                {authTab === 'password' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsSignInMode((prev) => !prev);
                      setErrorMsg('');
                    }}
                    className="w-full py-2 text-[13px] font-medium text-[#534341]"
                  >
                    {isSignInMode ? 'Need a new account? Sign up' : 'Already registered? Sign in'}
                  </button>
                )}
              </div>
            </form>
          )}

          {step === 'device_setup' && pendingSession && (
            <div className="flex-1 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#edf4ee] text-[#2c7a47] text-[12px] font-semibold mb-3">
                  <span>●</span>
                  <span>Signed in as {pendingSession.user.name}</span>
                </div>
                <h1 className="text-[24px] font-semibold text-[#201a19] font-outfit">
                  Device Protection & Push
                </h1>
                <p className="text-[13.5px] text-[#534341] mt-1.5 leading-relaxed">
                  Bind biometrics for instant login and keep real-time messages arriving reliably in the background.
                </p>

                <div className="mt-5 space-y-3">
                  {/* Biometrics Binding Card */}
                  <div className="p-4 rounded-[22px] bg-[#f6ebe9] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-[#201a19]">
                        Biometric Login Lock
                      </div>
                      <div className="text-[12.5px] text-[#534341] mt-0.5">
                        {isApk
                          ? 'Bind fingerprint / face via Android BiometricPrompt'
                          : 'Enable quick session lock preference'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleBindBiometrics}
                      disabled={busySetupKey === 'bio'}
                      className={`px-4 py-2 rounded-full text-[13px] font-semibold shrink-0 flex items-center gap-1.5 active:scale-95 transition-transform ${
                        biometricBound
                          ? 'bg-[#2c7a47] text-white'
                          : 'bg-[#fadad6] text-[#2c1513]'
                      }`}
                    >
                      {busySetupKey === 'bio' && <span className="btn-spinner" />}
                      <span>{biometricBound ? 'Bound' : 'Bind'}</span>
                    </button>
                  </div>

                  {/* Persistent Push Notifications Card */}
                  <div className="p-4 rounded-[22px] bg-[#f6ebe9] flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold text-[#201a19]">
                          Push Notifications
                        </div>
                        <div className="text-[12.5px] text-[#534341] mt-0.5">
                          Subscribe persistently via Mach Notify
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleEnableNotifications}
                        disabled={busySetupKey === 'notify'}
                        className={`px-4 py-2 rounded-full text-[13px] font-semibold shrink-0 flex items-center gap-1.5 active:scale-95 transition-transform ${
                          notifyDone
                            ? 'bg-[#2c7a47] text-white'
                            : 'bg-[#fadad6] text-[#2c1513]'
                        }`}
                      >
                        {busySetupKey === 'notify' && <span className="btn-spinner" />}
                        <span>{notifyDone ? 'Active' : 'Enable'}</span>
                      </button>
                    </div>
                    {notifySubId && (
                      <div className="text-[11px] text-[#534341] bg-[#fffaf9] rounded-xl px-2.5 py-1.5 font-mono truncate">
                        Sub ID: {notifySubId}
                      </div>
                    )}
                  </div>

                  {/* Battery Exemption (Native APK) */}
                  <div className="p-4 rounded-[22px] bg-[#f6ebe9] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-[#201a19]">
                        Background Delivery
                      </div>
                      <div className="text-[12.5px] text-[#534341] mt-0.5">
                        {isApk
                          ? 'Exempt from battery optimization for instant alerts'
                          : 'Native battery exemption applies on Android APK'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleEnableBatteryExemption}
                      disabled={busySetupKey === 'battery'}
                      className={`px-4 py-2 rounded-full text-[13px] font-semibold shrink-0 flex items-center gap-1.5 active:scale-95 transition-transform ${
                        batteryDone
                          ? 'bg-[#2c7a47] text-white'
                          : isApk
                            ? 'bg-[#fadad6] text-[#2c1513]'
                            : 'bg-[#ece0de] text-[#786664]'
                      }`}
                    >
                      {busySetupKey === 'battery' && <span className="btn-spinner" />}
                      <span>{batteryDone ? 'Unrestricted' : isApk ? 'Allow' : 'APK Only'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-6">
                <button
                  type="button"
                  onClick={handleFinishSetup}
                  className="w-full py-3.5 rounded-full bg-[#8f4a43] text-white font-medium text-[15.5px] active:scale-98 transition-transform shadow-xs"
                >
                  Open GoJiRa Messages
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Country Picker Bottom Sheet */}
      <div
        className={`bottom-sheet-backdrop ${countrySheetOpen ? 'active' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setCountrySheetOpen(false);
        }}
      >
        <div className="bottom-sheet-panel">
          <div className="w-10 h-1 bg-[#d4c2c0] rounded-full mx-auto mb-3" />
          <div className="text-[18px] font-semibold text-[#201a19] mb-3 font-outfit">
            Select country code
          </div>
          <input
            type="text"
            value={countryQuery}
            onChange={(e) => setCountryQuery(e.target.value)}
            placeholder="Search country or +dial code..."
            className="w-full px-4 py-2.5 rounded-full bg-[#f3e6e4] text-[14.5px] text-[#201a19] placeholder-[#786664] outline-none mb-3"
          />
          <div className="max-h-72 overflow-y-auto space-y-1">
            {filteredCountries.map((c) => (
              <button
                key={c.iso}
                type="button"
                onClick={() => {
                  setSelectedCountry(c);
                  setCountrySheetOpen(false);
                  triggerHaptic('light');
                }}
                className={`w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-left transition-colors ${
                  selectedCountry.iso === c.iso ? 'bg-[#fadad6]' : 'hover:bg-[#f2e5e3]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="text-[20px]">{c.flag}</span>
                  <span className="text-[14.5px] font-medium text-[#201a19]">{c.name}</span>
                </span>
                <span className="text-[14px] font-semibold text-[#8f4a43]">{c.dialCode}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
