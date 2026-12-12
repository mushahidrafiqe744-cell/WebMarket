import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Building2,
  Camera,
  Facebook,
  Linkedin,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Twitter,
  User,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  compressAvatarFile,
  getRememberedUserPreview,
  RememberedUserPreview,
} from '../lib/avatarHelper';
import { marketplace } from '../lib/marketplace';
import { UserProfile } from '../types';
import { EASE_OUT_EXPO } from './MotionPrimitives';
import { UserAvatar } from './UserAvatar';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot' | 'admin';
}

const WebMarketCartLogo: React.FC = () => (
  <svg
    viewBox="0 0 64 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-12 h-9 shrink-0"
    aria-hidden="true"
  >
    <path
      d="M8 12H18L24.5 31H47L53.5 16H21"
      stroke="#16A34A"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M27 16V31M36 16V31M45 16L43 31M22.5 23.5H50"
      stroke="#16A34A"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <circle cx="27" cy="38" r="3" fill="#15803D" />
    <circle cx="44" cy="38" r="3" fill="#15803D" />
    <path
      d="M14 39C26 44 42 42 54 31"
      stroke="#22C55E"
      strokeWidth="3"
      strokeLinecap="round"
    />
    <path
      d="M6 19H14M4 25H12"
      stroke="#16A34A"
      strokeWidth="2.8"
      strokeLinecap="round"
    />
  </svg>
);

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'login' }) => {
  const {
    user,
    token,
    authReady,
    siteInfo,
    setSession,
    navigate,
    notify,
    supabaseLive,
    recoveryMode,
    clearRecoveryMode,
  } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'admin'>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  // Login (Email + Password)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [loginErrorType, setLoginErrorType] = useState<'' | 'unconfirmed' | 'invalid'>('');
  const [liveLookupUser, setLiveLookupUser] = useState<RememberedUserPreview | null>(null);

  // Register (Passwordless Magic Link or Optional Password)
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<'buyer' | 'seller'>('buyer');
  const [regCompany, setRegCompany] = useState('');
  const [regAvatarUrl, setRegAvatarUrl] = useState('');
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [regNotice, setRegNotice] = useState('');
  const [regError, setRegError] = useState('');
  const [regMagicSentEmail, setRegMagicSentEmail] = useState('');

  // Forgot Password (legacy fallback)
  const [forgotStep, setForgotStep] = useState<'request' | 'reset' | 'supabase_sent'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');

  // Admin Access
  const [adminStatus, setAdminStatus] = useState<{
    adminClaimed: boolean;
    envPasscodeConfigured: boolean;
    authorizedEmailConfigured?: boolean;
  } | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminNotice, setAdminNotice] = useState('');
  const [adminMagicNotice, setAdminMagicNotice] = useState('');
  const [adminErrorType, setAdminErrorType] = useState<'' | 'unconfirmed' | 'invalid'>('');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);

  const brandName = siteInfo?.settings.marketplace_name || 'WebMarket';

  const routeAfterAuth = (prof: UserProfile) => {
    if (prof.role === 'admin') navigate({ page: 'admin' });
    else if (prof.role === 'seller') navigate({ page: 'seller' });
    else navigate({ page: 'buyer' });
  };

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (recoveryMode) {
      setMode('forgot');
    }
  }, [recoveryMode]);

  // Redirect already authenticated users directly to their dashboard
  useEffect(() => {
    if (authReady && user && token && !recoveryMode) {
      routeAfterAuth(user);
    }
  }, [authReady, user, token, recoveryMode]);

  useEffect(() => {
    if (mode === 'admin') {
      marketplace
        .checkAdminStatus()
        .then(setAdminStatus)
        .catch(() => {});
    }
  }, [mode, supabaseLive]);

  const activeCooldownEmail =
    mode === 'register'
      ? regMagicSentEmail || regEmail
      : mode === 'admin'
        ? adminEmail
        : loginEmail;

  useEffect(() => {
    if (!activeCooldownEmail) {
      setCooldownSec(0);
      return;
    }
    const sync = () => {
      setCooldownSec(marketplace.getEmailCooldownRemaining(activeCooldownEmail, 'magiclink'));
    };
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [activeCooldownEmail, loginNotice, regNotice, adminMagicNotice]);

  useEffect(() => {
    const clean = loginEmail.trim().toLowerCase();
    const localMatch = getRememberedUserPreview(clean);
    if (localMatch) {
      setLiveLookupUser(localMatch);
    } else {
      setLiveLookupUser(null);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const remote = await marketplace.lookupUserPreview(clean);
      if (!cancelled && remote) {
        setLiveLookupUser(remote);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loginEmail]);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLoginNotice('');
    setLoginErrorType('');
    try {
      const res = await marketplace.login(loginEmail, loginPassword);
      let activeUser = res.user;

      const cleanEmail = loginEmail.trim().toLowerCase();
      if (activeUser.role !== 'admin') {
        try {
          const isAllowedAdmin = await marketplace.isAuthorizedAdminEmail(cleanEmail);
          if (isAllowedAdmin) {
            const claimed = await marketplace.claimAdminFromSession(res.token, activeUser.full_name);
            if (claimed.role === 'admin') {
              activeUser = claimed;
            }
          }
        } catch {
          // Fall through with current user role
        }
      }

      setSession(res.token, activeUser);
      notify('success', `Welcome back, ${activeUser.full_name}.`);
      routeAfterAuth(activeUser);
    } catch (err: any) {
      const msg = err.message || 'Sign in failed.';
      const lower = msg.toLowerCase();
      if (lower.includes('not confirmed')) {
        setLoginErrorType('unconfirmed');
        setLoginNotice(msg);
      } else if (lower.includes('invalid email or password') || lower.includes('invalid login credentials')) {
        setLoginErrorType('invalid');
        setLoginNotice('Invalid email or password. Please check your credentials or reset your password.');
      } else {
        setLoginErrorType('invalid');
        setLoginNotice(msg);
      }
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegAvatarPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Please choose a PNG, JPG, or WEBP photo.');
      return;
    }
    setProcessingAvatar(true);
    try {
      const { dataUrl } = await compressAvatarFile(file);
      setRegAvatarUrl(dataUrl);
      notify('success', 'Profile photo added.');
    } catch (err: any) {
      notify('error', err.message || 'Could not load profile photo.');
    } finally {
      setProcessingAvatar(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPassword = regPassword.trim();
    if (trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      const msg = 'Password must be at least 6 characters (or leave blank for Magic Link only).';
      setRegError(msg);
      notify('error', msg);
      return;
    }
    setSubmitting(true);
    setRegNotice('');
    setRegError('');
    try {
      const res =
        trimmedPassword.length >= 6
          ? await marketplace.register({
              full_name: regName,
              email: regEmail,
              password: trimmedPassword,
              role: regRole,
              company: regCompany,
              avatar_data_url: regAvatarUrl || undefined,
            })
          : await marketplace.registerPasswordless({
              full_name: regName,
              email: regEmail,
              role: regRole,
              company: regCompany,
              avatar_data_url: regAvatarUrl || undefined,
            });
      if (res.confirmationRequired) {
        const target = regEmail.trim().toLowerCase();
        setRegMagicSentEmail(target);
        setRegNotice(
          res.message ||
            `Magic Login Link sent to ${target}. Open the email link to verify your account and enter your dashboard automatically.`
        );
        setCooldownSec(marketplace.getEmailCooldownRemaining(target, 'magiclink'));
        notify('success', 'Verification link sent to your email.');
        return;
      }
      if (res.token && res.user) {
        setSession(res.token, res.user);
        notify('success', 'Account created successfully.');
        routeAfterAuth(res.user);
      }
    } catch (err: any) {
      const msg = err.message || 'Registration failed.';
      setRegError(msg);
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendMagicLink = async (
    targetEmail: string,
    opts?: { role?: 'buyer' | 'seller'; full_name?: string; company?: string }
  ) => {
    if (!targetEmail.trim()) return;
    setResendingEmail(true);
    try {
      const res = await marketplace.sendMagicLink(targetEmail, opts);
      if (mode === 'register') setRegNotice(res.message);
      else setLoginNotice(res.message);
      setCooldownSec(marketplace.getEmailCooldownRemaining(res.email, 'magiclink'));
      notify('success', `Fresh Magic Login Link sent to ${res.email}.`);
    } catch (err: any) {
      notify('error', err.message || 'Could not resend Magic Login Link.');
    } finally {
      setResendingEmail(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await marketplace.forgotPassword(forgotEmail);
      setForgotMessage(res.message);
      setForgotStep(res.isSupabaseRecovery ? 'supabase_sent' : 'reset');
    } catch (err: any) {
      notify('error', err.message || 'Could not process reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (recoveryMode) {
        const res = await marketplace.updateSupabasePassword(newPassword);
        clearRecoveryMode();
        notify('success', res.message);
        setMode('login');
      } else {
        const res = await marketplace.resetPasswordWithCode(forgotEmail, resetCode, newPassword);
        notify('success', res.message);
        setMode('login');
        setForgotStep('request');
      }
    } catch (err: any) {
      notify('error', err.message || 'Failed to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async (targetEmail: string) => {
    if (!targetEmail.trim()) return;
    setResendingEmail(true);
    try {
      const res = await marketplace.resendConfirmation(targetEmail);
      notify('success', res.message);
    } catch (err: any) {
      notify('error', err.message || 'Could not resend confirmation email.');
    } finally {
      setResendingEmail(false);
    }
  };

  const handleAdminMagicLink = async () => {
    if (!adminEmail.trim()) {
      notify('error', 'Enter your authorized administrator email first.');
      return;
    }
    setSubmitting(true);
    setAdminNotice('');
    setAdminMagicNotice('');
    setAdminErrorType('');
    try {
      const res = await marketplace.sendAdminMagicLink(adminEmail);
      setAdminMagicNotice(res.message);
      setCooldownSec(marketplace.getEmailCooldownRemaining(res.email, 'magiclink'));
      notify('success', 'Admin Magic Login Link sent to your email.');
    } catch (err: any) {
      setAdminNotice(err.message || 'Could not send admin magic login link.');
      notify('error', err.message || 'Could not send admin magic login link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAdminNotice('');
    setAdminMagicNotice('');
    setAdminErrorType('');
    try {
      const res = await marketplace.login(adminEmail, adminPassword);
      let activeUser = res.user;
      if (activeUser.role !== 'admin') {
        try {
          activeUser = await marketplace.claimAdminFromSession(res.token, activeUser.full_name);
        } catch (claimErr: any) {
          await marketplace.logout();
          throw new Error(
            claimErr?.message ||
              'This account is not authorized for administrator access. Only authorized admin can access the Admin Console.'
          );
        }
      }
      if (activeUser.role !== 'admin') {
        await marketplace.logout();
        throw new Error('This account does not have administrator permissions.');
      }
      setSession(res.token, activeUser);
      notify('success', 'Signed in as Marketplace Administrator.');
      navigate({ page: 'admin' });
    } catch (err: any) {
      const msg = err.message || 'Admin sign in failed.';
      const lower = msg.toLowerCase();
      if (lower.includes('not confirmed')) {
        setAdminErrorType('unconfirmed');
        setAdminNotice(msg);
      } else if (lower.includes('invalid email or password') || lower.includes('invalid login credentials')) {
        setAdminErrorType('invalid');
        setAdminNotice(
          'Invalid email or password for this account. You can sign in using "Email Me an Admin Magic Link" below.'
        );
      } else {
        setAdminNotice(msg);
      }
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSocialShare = (network: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.origin).catch(() => {});
    }
    notify('info', `Marketplace link copied to share on ${network}.`);
  };

  const isRegisterView = mode === 'register';
  const illustrationSrc = isRegisterView
    ? '/assets/auth-register-art.png'
    : '/assets/auth-signin-art.png';

  const rememberedUser = useMemo(
    () => liveLookupUser || getRememberedUserPreview(loginEmail),
    [liveLookupUser, loginEmail]
  );

  const showcaseUser = isRegisterView
    ? regAvatarUrl || regName.trim()
      ? {
          full_name: regName.trim() || 'New Member',
          avatar_url: regAvatarUrl,
          subtitle: regRole === 'seller' ? 'Seller Signup' : 'Buyer Signup',
        }
      : null
    : rememberedUser
      ? {
          full_name: rememberedUser.full_name,
          avatar_url: rememberedUser.avatar_url,
          subtitle: rememberedUser.role
            ? `${rememberedUser.role.charAt(0).toUpperCase()}${rememberedUser.role.slice(1)} Account`
            : 'Registered Member',
        }
      : null;

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-gradient-to-br from-emerald-50 via-[#F4FBF7] to-emerald-100/70 py-10 sm:py-14 px-4 flex items-center justify-center">
      {/* Ambient Emerald Decorative Curves */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.06, 1], opacity: [0.45, 0.65, 0.45] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-emerald-300/35 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.08, 1], opacity: [0.4, 0.6, 0.4] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -bottom-28 -right-24 w-[28rem] h-[28rem] rounded-full bg-green-300/35 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
        className="relative z-10 w-full max-w-[980px] bg-white rounded-3xl border border-emerald-100 shadow-[0_24px_60px_-15px_rgba(22,163,74,0.16)] overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Visual & Brand Column */}
          <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-between bg-white relative overflow-hidden">
            {/* Brand Lockup */}
            <div className="flex items-center gap-3">
              <WebMarketCartLogo />
              <div>
                <div className="font-display text-2xl font-bold tracking-tight leading-none">
                  {brandName === 'WebMarket' ? (
                    <>
                      <span className="text-slate-900">Web</span>
                      <span className="text-emerald-600">Market</span>
                    </>
                  ) : (
                    <span className="text-slate-900">{brandName}</span>
                  )}
                </div>
                <p className="text-xs font-medium text-slate-600 mt-1">
                  Shop Smart <span aria-hidden="true">·</span> Buy Better
                </p>
              </div>
            </div>

            {/* 3D Illustration or Signed-Up User Portrait Showcase */}
            <div className="my-6 flex items-center justify-center relative min-h-[290px]">
              <AnimatePresence mode="wait">
                {showcaseUser?.avatar_url ? (
                  <motion.div
                    key={`user-portrait-${showcaseUser.avatar_url.slice(0, 48)}`}
                    initial={{ opacity: 0, scale: 0.94, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -8 }}
                    transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                    className="w-full max-w-[300px] flex flex-col items-center text-center"
                  >
                    <div className="w-full max-w-[260px] rounded-3xl overflow-hidden border-2 border-emerald-100 bg-emerald-50/40 shadow-[0_20px_48px_-14px_rgba(22,163,74,0.24)]">
                      <img
                        src={showcaseUser.avatar_url}
                        alt={showcaseUser.full_name}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[300px] object-contain bg-white mx-auto block"
                      />
                    </div>
                    <div className="mt-3.5 space-y-0.5">
                      <div className="font-display text-lg font-bold text-slate-900">
                        {showcaseUser.full_name}
                      </div>
                      <div className="text-xs font-semibold text-emerald-700">
                        {showcaseUser.subtitle}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={illustrationSrc}
                    initial={{ opacity: 0, scale: 0.95, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -8 }}
                    transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
                    className="w-full max-w-[340px] relative"
                  >
                    <motion.img
                      animate={{ y: [0, -5, 0] }}
                      transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
                      src={illustrationSrc}
                      alt={
                        isRegisterView
                          ? 'WebMarket verified marketplace illustration'
                          : 'WebMarket buyer sign in illustration'
                      }
                      style={{
                        maskImage: 'radial-gradient(96% 96% at 50% 48%, black 72%, transparent 100%)',
                        WebkitMaskImage:
                          'radial-gradient(96% 96% at 50% 48%, black 72%, transparent 100%)',
                      }}
                      className="w-full h-auto max-h-[370px] object-contain mx-auto select-none"
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Left Column Footer */}
            {isRegisterView ? (
              <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 pt-2">
                <span className="w-6 h-6 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </span>
                <span>
                  Secure <span aria-hidden="true">·</span> Fast <span aria-hidden="true">·</span> Easy
                </span>
              </div>
            ) : (
              <div className="hidden lg:flex items-center gap-3 pt-2">
                <span className="text-xs font-medium text-slate-600">Follow Us:</span>
                <div className="flex items-center gap-2">
                  {[
                    { name: 'Facebook', Icon: Facebook },
                    { name: 'Twitter', Icon: Twitter },
                    { name: 'YouTube', Icon: Youtube },
                    { name: 'LinkedIn', Icon: Linkedin },
                  ].map(({ name, Icon }) => (
                    <motion.button
                      key={name}
                      type="button"
                      whileHover={{ y: -2, scale: 1.08 }}
                      whileTap={{ scale: 0.92 }}
                      onClick={() => handleSocialShare(name)}
                      aria-label={`Share on ${name}`}
                      className="w-7 h-7 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center transition-colors shadow-xs"
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </motion.button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Form Column */}
          <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-between bg-white border-t lg:border-t-0 lg:border-l border-slate-100">
            <div className="space-y-6">
              {mode !== 'admin' && (
                <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
                  {[
                    { id: 'login', label: 'Sign In' },
                    { id: 'register', label: 'Register' },
                    { id: 'forgot', label: 'Reset' },
                  ].map((tab) => {
                    const selected = mode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMode(tab.id as typeof mode)}
                        className={`relative flex-1 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          selected ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="auth-mode-tab-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 bg-emerald-600 rounded-lg shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <AnimatePresence mode="wait">
                {mode === 'login' && (
                  <motion.form
                    key="auth-login"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    onSubmit={handlePasswordLogin}
                    className="space-y-4"
                  >
                    <div>
                      <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
                        Sign in to <span className="text-emerald-600">{brandName}</span>
                      </h1>
                      <p className="text-xs text-slate-500 mt-1">
                        Sign in using your registered email address and password.
                      </p>
                    </div>

                    <AnimatePresence>
                      {rememberedUser && (
                        <motion.div
                          initial={{ opacity: 0, y: -6, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.97 }}
                          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                          className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80"
                        >
                          <UserAvatar
                            src={rememberedUser.avatar_url}
                            name={rememberedUser.full_name}
                            size="lg"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {rememberedUser.full_name}
                            </div>
                            <div className="text-[11px] text-emerald-700 truncate">
                              {rememberedUser.role
                                ? `Signed-up ${rememberedUser.role} account`
                                : 'Registered account detected'}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {loginNotice && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`p-3.5 border rounded-xl text-xs space-y-2 ${
                          loginErrorType === 'invalid'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        }`}
                      >
                        <p>{loginNotice}</p>
                        {loginErrorType === 'unconfirmed' && supabaseLive && loginEmail && (
                          <button
                            type="button"
                            disabled={resendingEmail}
                            onClick={() => handleResendConfirmation(loginEmail)}
                            className="font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                          >
                            {resendingEmail ? 'Resending...' : 'Resend Confirmation Email'}
                          </button>
                        )}
                        {loginErrorType === 'invalid' && (
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRegEmail(loginEmail);
                                setLoginNotice('');
                                setMode('register');
                              }}
                              className="font-semibold text-emerald-700 hover:underline"
                            >
                              Create Account
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setForgotEmail(loginEmail);
                                setLoginNotice('');
                                setMode('forgot');
                              }}
                              className="font-semibold text-slate-700 hover:underline"
                            >
                              Reset Password
                            </button>
                          </div>
                        )}
                      </motion.div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Email Address
                      </label>
                      <div className="relative flex items-center">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                        <input
                          type="email"
                          required
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="you@company.com"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Password
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                        <input
                          type="password"
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <button
                        type="button"
                        onClick={() => setMode('register')}
                        className="text-slate-600 hover:text-slate-900 font-medium"
                      >
                        New to {brandName}?{' '}
                        <span className="text-emerald-600 font-semibold">Register</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotEmail(loginEmail);
                          setMode('forgot');
                        }}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <motion.button
                      type="submit"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      disabled={submitting}
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors shadow-sm inline-flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
                      <LogIn className="w-4 h-4" />
                    </motion.button>
                  </motion.form>
                )}

                {mode === 'register' && (
                  <motion.form
                    key="auth-register"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    onSubmit={handleRegister}
                    className="space-y-3.5"
                  >
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 mb-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        Passwordless Registration
                      </div>
                      <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
                        Create an Account
                      </h1>
                      <p className="text-xs text-slate-500 mt-1">
                        Enter your name and email—we&apos;ll send a secure single-use Magic Login Link directly to your dashboard.
                      </p>
                    </div>

                    {regError && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900"
                      >
                        {regError}
                      </motion.div>
                    )}

                    {regNotice && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-2"
                      >
                        <div className="flex items-center gap-2 font-semibold text-emerald-800">
                          <MailCheck className="w-4 h-4 shrink-0" />
                          Magic Login Link Sent
                        </div>
                        <p>{regNotice}</p>
                        {supabaseLive && (regMagicSentEmail || regEmail) && (
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            <button
                              type="button"
                              disabled={resendingEmail || cooldownSec > 0}
                              onClick={() =>
                                handleResendMagicLink(regMagicSentEmail || regEmail, {
                                  role: regRole,
                                  full_name: regName,
                                  company: regCompany,
                                })
                              }
                              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${resendingEmail ? 'animate-spin' : ''}`} />
                              {resendingEmail
                                ? 'Resending...'
                                : cooldownSec > 0
                                  ? `Resend link in ${cooldownSec}s`
                                  : 'Resend Magic Link'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRegNotice('');
                                setRegMagicSentEmail('');
                              }}
                              className="font-semibold text-slate-700 hover:underline"
                            >
                              Edit Details
                            </button>
                          </div>
                        )}
                      </motion.div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setRegRole('buyer')}
                        className={`py-2.5 px-3 text-xs font-semibold rounded-xl border transition-colors ${
                          regRole === 'buyer'
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        Buyer Account
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setRegRole('seller')}
                        className={`py-2.5 px-3 text-xs font-semibold rounded-xl border transition-colors ${
                          regRole === 'seller'
                            ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        Seller Account
                      </motion.button>
                    </div>

                    {/* Profile Photo Upload on Sign Up */}
                    <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          src={regAvatarUrl}
                          name={regName || regEmail || 'User'}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800">
                            Profile Photo (Optional)
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {regAvatarUrl
                              ? 'Shown on your profile & navbar'
                              : 'PNG, JPG or WEBP'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:border-emerald-500 text-xs font-semibold text-slate-700 hover:text-emerald-700 rounded-lg cursor-pointer transition-colors">
                          <Camera className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{processingAvatar ? 'Loading...' : regAvatarUrl ? 'Change' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleRegAvatarPick}
                            className="hidden"
                          />
                        </label>
                        {regAvatarUrl && (
                          <button
                            type="button"
                            onClick={() => setRegAvatarUrl('')}
                            aria-label="Remove profile photo"
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                      <div className="relative flex items-center">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="Jane Cooper"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                      <div className="relative flex items-center">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="you@company.com"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Studio / Company (Optional)
                      </label>
                      <div className="relative flex items-center">
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                        <input
                          type="text"
                          value={regCompany}
                          onChange={(e) => setRegCompany(e.target.value)}
                          placeholder="Apex Digital Studio"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Password (Optional — leave blank for Magic Link only)
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                        <input
                          type="password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Min 6 chars, or leave empty for Magic Link"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <motion.button
                      type="submit"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      disabled={submitting || (Boolean(regMagicSentEmail) && cooldownSec > 0)}
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors shadow-sm inline-flex items-center justify-center gap-2"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'Creating Account & Sending Link...'
                          : 'Create Account & Send Magic Link'}
                      </span>
                    </motion.button>
                  </motion.form>
                )}

                {mode === 'forgot' && (
                  <motion.div
                    key="auth-forgot"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-4"
                  >
                    <div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">Reset Password</h1>
                      <p className="text-xs text-slate-500 mt-1">
                        {recoveryMode
                          ? 'Enter your new account password below.'
                          : 'Enter your registered email address to receive a password reset link.'}
                      </p>
                    </div>
                    {recoveryMode ? (
                      <form onSubmit={handleResetPassword} className="space-y-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1.5">New Password</label>
                          <div className="relative flex items-center">
                            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="At least 6 characters"
                              className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white"
                            />
                          </div>
                        </div>
                        <motion.button
                          type="submit"
                          whileTap={{ scale: 0.98 }}
                          disabled={submitting}
                          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                        >
                          {submitting ? 'Updating...' : 'Save New Password'}
                        </motion.button>
                      </form>
                    ) : forgotStep === 'request' ? (
                      <form onSubmit={handleForgotRequest} className="space-y-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1.5">Account Email</label>
                          <div className="relative flex items-center">
                            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                            <input
                              type="email"
                              required
                              value={forgotEmail}
                              onChange={(e) => setForgotEmail(e.target.value)}
                              placeholder="you@company.com"
                              className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white"
                            />
                          </div>
                        </div>
                        <motion.button
                          type="submit"
                          whileTap={{ scale: 0.98 }}
                          disabled={submitting}
                          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                        >
                          {submitting ? 'Requesting...' : 'Send Password Reset'}
                        </motion.button>
                      </form>
                    ) : forgotStep === 'supabase_sent' ? (
                      <div className="space-y-4">
                        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                          {forgotMessage}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotStep('request');
                            setMode('login');
                          }}
                          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                        >
                          Return to Sign In
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleResetPassword} className="space-y-4">
                        {forgotMessage && (
                          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                            {forgotMessage}
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">6-Digit Reset Code</label>
                          <input
                            type="text"
                            required
                            value={resetCode}
                            onChange={(e) => setResetCode(e.target.value)}
                            placeholder="Enter 6-digit code"
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                        >
                          {submitting ? 'Updating...' : 'Update Password'}
                        </button>
                      </form>
                    )}
                  </motion.div>
                )}

                {mode === 'admin' && (
                  <motion.div
                    key="auth-admin"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-4"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="w-4 h-4" />
                      Protected Marketplace Administration
                    </div>

                    <div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">Admin Sign In</h1>
                      <p className="text-xs text-slate-500 mt-1">
                        Sign in with your authorized administrator email via Magic Link or password.
                      </p>
                    </div>

                    {adminStatus && !adminStatus.adminClaimed && (
                      <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-1">
                        <p className="font-semibold text-emerald-800">First-Run Primary Admin Initialization</p>
                        <p>
                          No active administrator is registered yet. Signing in with the server-authorized
                          administrator email will claim and initialize Primary Administrator privileges
                          automatically.
                        </p>
                      </div>
                    )}

                    {adminMagicNotice && (
                      <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-1.5">
                        <div className="flex items-center gap-2 font-semibold text-emerald-800">
                          <MailCheck className="w-4 h-4 shrink-0" />
                          Admin Magic Link Sent
                        </div>
                        <p>{adminMagicNotice}</p>
                      </div>
                    )}

                    {adminNotice && (
                      <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-2">
                        <p>{adminNotice}</p>
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          {adminErrorType === 'unconfirmed' && supabaseLive && adminEmail && (
                            <button
                              type="button"
                              disabled={resendingEmail}
                              onClick={() => handleResendConfirmation(adminEmail)}
                              className="font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                            >
                              {resendingEmail ? 'Resending...' : 'Resend Verification Email'}
                            </button>
                          )}
                          {adminErrorType === 'invalid' && (
                            <button
                              type="button"
                              onClick={() => {
                                setForgotEmail(adminEmail);
                                setAdminNotice('');
                                setMode('forgot');
                              }}
                              className="font-semibold text-emerald-700 hover:underline"
                            >
                              Reset Password via Email
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleAdminLogin} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Administrator Email
                        </label>
                        <div className="relative flex items-center">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                          <input
                            type="email"
                            required
                            value={adminEmail}
                            onChange={(e) => setAdminEmail(e.target.value)}
                            placeholder="admin@webmarket.io"
                            className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white"
                          />
                        </div>
                      </div>
                      {supabaseLive && (
                        <button
                          type="button"
                          disabled={submitting || cooldownSec > 0}
                          onClick={handleAdminMagicLink}
                          className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 text-emerald-800 text-xs font-semibold rounded-xl transition-colors"
                        >
                          {submitting
                            ? 'Sending...'
                            : cooldownSec > 0
                              ? `Resend Admin Magic Link in ${cooldownSec}s`
                              : 'Email Me an Admin Magic Login Link'}
                        </button>
                      )}
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                        <div className="relative flex items-center">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                          <input
                            type="password"
                            required
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                            placeholder="Enter your admin password"
                            className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(adminEmail);
                            setMode('forgot');
                          }}
                          className="text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.98 }}
                        disabled={submitting}
                        className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors"
                      >
                        {submitting ? 'Signing In...' : 'Sign In to Admin Console'}
                      </motion.button>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Column Trust Badge */}
            {!isRegisterView && (
              <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-xs font-medium text-slate-600">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                </span>
                <span>Your Trusted Online Marketplace</span>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

