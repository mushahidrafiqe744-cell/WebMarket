import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Loader2, MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';

export const AuthCallbackPage: React.FC = () => {
  const { callbackStatus, callbackError, navigate, notify } = useAuth();
  const [resendEmail, setResendEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!resendEmail) return;
    const sync = () => {
      setCooldown(marketplace.getEmailCooldownRemaining(resendEmail, 'magiclink'));
    };
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [resendEmail, sentMessage]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setSending(true);
    setSentMessage('');
    try {
      const res = await marketplace.sendMagicLink(resendEmail);
      setSentMessage(res.message);
      setCooldown(marketplace.getEmailCooldownRemaining(resendEmail, 'magiclink'));
      notify('success', 'Fresh Magic Login Link sent to your email.');
    } catch (err: any) {
      notify('error', err.message || 'Could not send a new Magic Login Link.');
    } finally {
      setSending(false);
    }
  };

  if (callbackStatus === 'verifying' || callbackStatus === 'idle') {
    return (
      <div className="max-w-md mx-auto px-4 py-20">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-600">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Verifying Your Magic Login Link
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Validating your single-use authentication token and preparing your WebMarket dashboard...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white border border-slate-200 rounded-2xl p-7 sm:p-8 space-y-5 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0 text-rose-600">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Magic Link Invalid or Expired
            </h1>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {callbackError ||
                'This authentication link has expired, is malformed, or has already been used. Each Magic Link works only once.'}
            </p>
          </div>
        </div>

        {sentMessage ? (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-800">
              <MailCheck className="w-4 h-4 shrink-0" />
              New Magic Link Sent
            </div>
            <p>{sentMessage}</p>
          </div>
        ) : null}

        <form onSubmit={handleResend} className="space-y-3 pt-1 border-t border-slate-100">
          <label className="block text-xs font-medium text-slate-700">
            Request a Fresh Single-Use Magic Link
          </label>
          <input
            type="email"
            required
            value={resendEmail}
            onChange={(e) => setResendEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
          />
          <button
            type="submit"
            disabled={sending || cooldown > 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${sending ? 'animate-spin' : ''}`} />
            {sending
              ? 'Sending Link...'
              : cooldown > 0
                ? `Resend available in ${cooldown}s`
                : 'Send New Magic Login Link'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => navigate({ page: 'auth', mode: 'login' })}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to Sign In
        </button>
      </div>
    </div>
  );
};
