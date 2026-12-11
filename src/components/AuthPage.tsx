import React, { useEffect, useState } from 'react';
import { MailCheck, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { UserProfile } from '../types';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot' | 'admin';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'login' }) => {
  const {
    user,
    token,
    authReady,
    setSession,
    navigate,
    notify,
    supabaseLive,
    recoveryMode,
    clearRecoveryMode,
  } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'admin'>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  // Login (Passwordless Magic Link primary + optional password fallback)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [usePasswordLogin, setUsePasswordLogin] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');
  const [loginMagicSentEmail, setLoginMagicSentEmail] = useState('');
  const [loginErrorType, setLoginErrorType] = useState<'' | 'unconfirmed' | 'invalid'>('');

  // Register (Passwordless Magic Link)
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRole, setRegRole] = useState<'buyer' | 'seller'>('buyer');
  const [regCompany, setRegCompany] = useState('');
  const [regNotice, setRegNotice] = useState('');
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
        : loginMagicSentEmail || loginEmail;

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

  const handleSendMagicLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim()) {
      notify('error', 'Enter your email address first to receive a Magic Login Link.');
      return;
    }
    setSubmitting(true);
    setLoginNotice('');
    setLoginErrorType('');
    try {
      const res = await marketplace.sendMagicLink(loginEmail);
      setLoginMagicSentEmail(res.email);
      setLoginNotice(res.message);
      setCooldownSec(marketplace.getEmailCooldownRemaining(res.email, 'magiclink'));
      notify('success', 'Magic Login Link sent to your email.');
    } catch (err: any) {
      notify('error', err.message || 'Could not send Magic Login Link.');
    } finally {
      setSubmitting(false);
    }
  };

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
        setLoginNotice(
          'Invalid email or password. You can sign in instantly without a password using a Magic Login Link.'
        );
      }
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setRegNotice('');
    try {
      const res = await marketplace.registerPasswordless({
        full_name: regName,
        email: regEmail,
        role: regRole,
        company: regCompany,
      });
      if (res.confirmationRequired) {
        const target = res.email || regEmail.trim().toLowerCase();
        setRegMagicSentEmail(target);
        setRegNotice(
          res.message ||
            `Magic Login Link sent to ${target}. Open the email link to verify your account and enter your dashboard automatically.`
        );
        setCooldownSec(marketplace.getEmailCooldownRemaining(target, 'magiclink'));
        notify('success', 'Magic Login Link sent to your email.');
        return;
      }
      if (res.token && res.user) {
        setSession(res.token, res.user);
        notify('success', 'Account created successfully.');
        routeAfterAuth(res.user);
      }
    } catch (err: any) {
      notify('error', err.message || 'Registration failed.');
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

  return (
    <div className="max-w-lg mx-auto px-4 py-14">
      <div className="bg-white border border-slate-200 rounded-2xl p-7 sm:p-8 space-y-6 shadow-xs">
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          {[
            { id: 'login', label: 'Sign In' },
            { id: 'register', label: 'Register' },
            { id: 'forgot', label: 'Reset' },
            { id: 'admin', label: 'Admin' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id as typeof mode)}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === tab.id ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === 'login' && (
          <div className="space-y-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                Passwordless Magic Link Sign-In
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900">Sign in to WebMarket</h1>
              <p className="text-xs text-slate-500 mt-1">
                {usePasswordLogin
                  ? 'Sign in with your account email and password.'
                  : 'Enter your registered email to receive a single-use Magic Login Link directly to your dashboard.'}
              </p>
            </div>

            {loginNotice && (
              <div
                className={`p-4 border rounded-xl text-xs space-y-2 ${
                  loginErrorType === 'invalid'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {loginMagicSentEmail && loginErrorType === '' && (
                  <div className="flex items-center gap-2 font-semibold text-emerald-800">
                    <MailCheck className="w-4 h-4 shrink-0" />
                    Check Your Email Inbox
                  </div>
                )}
                <p>{loginNotice}</p>
                {loginMagicSentEmail && loginErrorType === '' && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={resendingEmail || cooldownSec > 0}
                      onClick={() => handleResendMagicLink(loginMagicSentEmail)}
                      className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${resendingEmail ? 'animate-spin' : ''}`} />
                      {resendingEmail
                        ? 'Resending...'
                        : cooldownSec > 0
                          ? `Resend link in ${cooldownSec}s`
                          : 'Resend Magic Link'}
                    </button>
                    <span className="text-[11px] text-emerald-800/80">
                      Single-use link expires automatically.
                    </span>
                  </div>
                )}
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
                        setUsePasswordLogin(false);
                        setLoginNotice('');
                        setLoginErrorType('');
                      }}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      Use Magic Login Link Instead
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegEmail(loginEmail);
                        setLoginNotice('');
                        setMode('register');
                      }}
                      className="font-semibold text-slate-700 hover:underline"
                    >
                      Create Account
                    </button>
                  </div>
                )}
              </div>
            )}

            {!usePasswordLogin ? (
              <form onSubmit={handleSendMagicLogin} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || cooldownSec > 0}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {submitting
                    ? 'Sending Magic Link...'
                    : cooldownSec > 0
                      ? `Wait ${cooldownSec}s to Resend`
                      : 'Send Magic Login Link'}
                </button>
                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className="text-slate-600 hover:text-slate-900 font-medium"
                  >
                    New to WebMarket? Register
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUsePasswordLogin(true);
                      setLoginNotice('');
                      setLoginErrorType('');
                    }}
                    className="text-emerald-700 hover:underline font-medium"
                  >
                    Sign in with password instead
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handlePasswordLogin} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setUsePasswordLogin(false);
                      setLoginNotice('');
                      setLoginErrorType('');
                    }}
                    className="text-xs font-medium text-emerald-700 hover:underline"
                  >
                    Use Magic Login Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('forgot')}
                    className="text-xs font-medium text-slate-600 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                Passwordless Registration
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900">Create an Account</h1>
              <p className="text-xs text-slate-500 mt-1">
                Enter your name and email—we&apos;ll send a secure single-use Magic Login Link directly to your dashboard.
              </p>
            </div>

            {regNotice && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-2">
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
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRegRole('buyer')}
                className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                  regRole === 'buyer'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                Buyer Account
              </button>
              <button
                type="button"
                onClick={() => setRegRole('seller')}
                className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                  regRole === 'seller'
                    ? 'bg-emerald-700 border-emerald-700 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                Seller Account
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Jane Cooper"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Studio / Company (Optional)</label>
              <input
                type="text"
                value={regCompany}
                onChange={(e) => setRegCompany(e.target.value)}
                placeholder="Apex Digital Studio"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || (Boolean(regMagicSentEmail) && cooldownSec > 0)}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {submitting
                ? 'Creating Account & Sending Link...'
                : 'Create Account & Send Magic Link'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">Reset Password</h1>
              <p className="text-xs text-slate-500 mt-1">
                {recoveryMode
                  ? 'Enter your new account password below.'
                  : 'For legacy password accounts—or switch to Sign In for instant passwordless Magic Link login.'}
              </p>
            </div>
            {recoveryMode ? (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                >
                  {submitting ? 'Updating...' : 'Save New Password'}
                </button>
              </form>
            ) : forgotStep === 'request' ? (
              <form onSubmit={handleForgotRequest} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Account Email</label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                >
                  {submitting ? 'Requesting...' : 'Send Password Reset'}
                </button>
              </form>
            ) : forgotStep === 'supabase_sent' ? (
              <div className="space-y-4">
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                  {forgotMessage}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setForgotStep('request');
                    setMode('login');
                  }}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                >
                  Return to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                {forgotMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                    {forgotMessage}
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-600 mb-1">6-Digit Reset Code</label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                >
                  {submitting ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            )}
          </div>
        )}

        {mode === 'admin' && (
          <div className="space-y-4">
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
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-1">
                <p className="font-semibold text-emerald-800">First-Run Primary Admin Initialization</p>
                <p>
                  No active administrator is registered yet. Signing in with the server-authorized
                  administrator email will claim and initialize Primary Administrator privileges
                  automatically.
                </p>
              </div>
            )}

            {adminMagicNotice && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-emerald-800">
                  <MailCheck className="w-4 h-4 shrink-0" />
                  Admin Magic Link Sent
                </div>
                <p>{adminMagicNotice}</p>
              </div>
            )}

            {adminNotice && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 space-y-2">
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
                <label className="block text-xs text-slate-600 mb-1">Administrator Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@webmarket.io"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              {supabaseLive && (
                <button
                  type="button"
                  disabled={submitting || cooldownSec > 0}
                  onClick={handleAdminMagicLink}
                  className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 text-emerald-800 text-xs font-semibold rounded-lg transition-colors"
                >
                  {submitting
                    ? 'Sending...'
                    : cooldownSec > 0
                      ? `Resend Admin Magic Link in ${cooldownSec}s`
                      : 'Email Me an Admin Magic Login Link'}
                </button>
              )}
              <div>
                <label className="block text-xs text-slate-600 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter your admin password"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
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
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {submitting ? 'Signing In...' : 'Sign In to Admin Console'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
