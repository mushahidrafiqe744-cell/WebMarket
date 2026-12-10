import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { UserProfile } from '../types';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot' | 'admin';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'login' }) => {
  const { setSession, navigate, notify, supabaseLive, recoveryMode, clearRecoveryMode } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'admin'>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  // Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginNotice, setLoginNotice] = useState('');

  // Register
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<'buyer' | 'seller'>('buyer');
  const [regCompany, setRegCompany] = useState('');
  const [regNotice, setRegNotice] = useState('');

  // Forgot Password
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
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminNotice, setAdminNotice] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (recoveryMode) {
      setMode('forgot');
    }
  }, [recoveryMode]);

  useEffect(() => {
    if (mode === 'admin') {
      marketplace
        .checkAdminStatus()
        .then(setAdminStatus)
        .catch(() => {});
    }
  }, [mode, supabaseLive]);

  const routeAfterAuth = (user: UserProfile) => {
    if (user.role === 'admin') navigate({ page: 'admin' });
    else if (user.role === 'seller') navigate({ page: 'seller' });
    else navigate({ page: 'buyer' });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLoginNotice('');
    try {
      const res = await marketplace.login(loginEmail, loginPassword);
      setSession(res.token, res.user);
      notify('success', `Welcome back, ${res.user.full_name}.`);
      routeAfterAuth(res.user);
    } catch (err: any) {
      const msg = err.message || 'Sign in failed.';
      if (msg.toLowerCase().includes('not confirmed')) {
        setLoginNotice(msg);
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
      const res = await marketplace.register({
        full_name: regName,
        email: regEmail,
        password: regPassword,
        role: regRole,
        company: regCompany,
      });
      if (res.confirmationRequired) {
        setRegNotice(res.message || 'Please check your email inbox to verify your account.');
        notify('info', 'Confirmation email sent. Verify your email then sign in.');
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

  const handleAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAdminNotice('');
    try {
      const res = await marketplace.bootstrapAdmin({
        full_name: adminName,
        email: adminEmail,
        password: adminPassword,
      });
      if (res.confirmationRequired) {
        setAdminNotice(
          res.message ||
            'Verification email sent. Confirm your email inbox, then sign in on the Admin tab.'
        );
        notify('info', 'Confirmation email sent to your authorized admin email.');
        return;
      }
      if (res.token && res.user) {
        setSession(res.token, res.user);
        notify('success', 'Administrator account initialized.');
        navigate({ page: 'admin' });
      }
    } catch (err: any) {
      notify('error', err.message || 'Admin initialization failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminPasscodeClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await marketplace.claimAdminWithPasscode({
        email: adminEmail,
        passcode: adminPasscode,
        full_name: adminName,
      });
      setSession(res.token, res.user);
      notify('success', 'Authenticated as marketplace administrator.');
      navigate({ page: 'admin' });
    } catch (err: any) {
      notify('error', err.message || 'Invalid admin passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAdminNotice('');
    try {
      const res = await marketplace.login(adminEmail, adminPassword);
      let activeUser = res.user;
      if (activeUser.role !== 'admin') {
        if (supabaseLive && adminStatus && !adminStatus.adminClaimed) {
          activeUser = await marketplace.claimAdminFromSession(res.token, activeUser.full_name);
        } else {
          await marketplace.logout();
          notify('error', 'This account does not have administrator permissions.');
          setSubmitting(false);
          return;
        }
      }
      setSession(res.token, activeUser);
      notify('success', 'Signed in to Admin Console.');
      navigate({ page: 'admin' });
    } catch (err: any) {
      const msg = err.message || 'Admin sign in failed.';
      if (msg.toLowerCase().includes('not confirmed')) {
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
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">Sign in to WebMarket</h1>
              <p className="text-xs text-slate-500 mt-1">
                Access your buyer acquisitions, seller listings, and messages.
              </p>
            </div>
            {loginNotice && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-2">
                <p>{loginNotice}</p>
                {supabaseLive && loginEmail && (
                  <button
                    type="button"
                    disabled={resendingEmail}
                    onClick={() => handleResendConfirmation(loginEmail)}
                    className="font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                  >
                    {resendingEmail ? 'Resending...' : 'Resend Confirmation Email'}
                  </button>
                )}
              </div>
            )}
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
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setMode('forgot')}
                className="text-xs font-medium text-emerald-700 hover:underline"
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

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">Create an Account</h1>
              <p className="text-xs text-slate-500 mt-1">
                Join as a Buyer to acquire websites or as a Seller to list your builds.
              </p>
            </div>

            {regNotice && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-2">
                <p>{regNotice}</p>
                {supabaseLive && regEmail && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={resendingEmail}
                      onClick={() => handleResendConfirmation(regEmail)}
                      className="font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                    >
                      {resendingEmail ? 'Resending...' : 'Resend Confirmation Email'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginEmail(regEmail);
                        setMode('login');
                      }}
                      className="font-semibold text-slate-700 hover:underline"
                    >
                      Already confirmed? Sign In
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
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Studio / Company (Optional)</label>
              <input
                type="text"
                value={regCompany}
                onChange={(e) => setRegCompany(e.target.value)}
                placeholder="Apex Digital Studio"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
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
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Password (min 6 chars)</label>
              <input
                type="password"
                required
                minLength={6}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Create a secure password"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {submitting ? 'Creating Account...' : 'Create Account'}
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
                  : 'Request a password reset to regain access to your account.'}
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

            {adminStatus && !adminStatus.adminClaimed && !adminStatus.envPasscodeConfigured ? (
              <form onSubmit={handleAdminBootstrap} className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    First-Run Admin Setup
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Only the authorized administrator email configured on the server can initialize
                    the primary admin account (locks automatically once claimed).
                  </p>
                </div>
                {adminNotice && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-2">
                    <p>{adminNotice}</p>
                    {supabaseLive && adminEmail && (
                      <button
                        type="button"
                        disabled={resendingEmail}
                        onClick={() => handleResendConfirmation(adminEmail)}
                        className="font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                      >
                        {resendingEmail ? 'Resending...' : 'Resend Verification Email'}
                      </button>
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Administrator Name</label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Operations Lead"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Administrator Email</label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@webmarket.io"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Admin Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Choose a strong password"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg"
                >
                  {submitting ? 'Initializing...' : 'Claim & Initialize Admin Account'}
                </button>
              </form>
            ) : adminStatus?.envPasscodeConfigured ? (
              <form onSubmit={handleAdminPasscodeClaim} className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Admin Passcode Sign-In
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Verified server-side against configured environment credentials.
                  </p>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Admin Email</label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Admin Passcode</label>
                  <input
                    type="password"
                    required
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg"
                >
                  {submitting ? 'Verifying...' : 'Access Admin Console'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Admin Sign In</h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter your authorized administrator credentials.
                  </p>
                </div>
                {adminNotice && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-2">
                    <p>{adminNotice}</p>
                    {supabaseLive && adminEmail && (
                      <button
                        type="button"
                        disabled={resendingEmail}
                        onClick={() => handleResendConfirmation(adminEmail)}
                        className="font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                      >
                        {resendingEmail ? 'Resending...' : 'Resend Verification Email'}
                      </button>
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Administrator Email</label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg"
                >
                  {submitting ? 'Signing In...' : 'Sign In to Admin Console'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
