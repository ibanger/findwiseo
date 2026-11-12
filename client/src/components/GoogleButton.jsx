import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// "Continue with Google". A normal link, not a fetch: sign-in is a full-page trip to Google and back.
// Shown only when the server has Google Sign-In configured.
export default function GoogleButton({ returnTo = '/dashboard', label = 'Continue with Google' }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    api('/api/auth/providers').then((d) => setEnabled(Boolean(d.google))).catch(() => setEnabled(false));
  }, []);
  if (!enabled) return null;
  return (
    <>
      <a className="btn btn--ghost btn--google" href={`/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.5z" />
          <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
        </svg>
        {label}
      </a>
      <p className="divider" aria-hidden="true"><span>or</span></p>
    </>
  );
}

// Messages for the ?error= codes the server uses after a Google sign-in. Unknown codes get a generic message.
export const GOOGLE_ERRORS = {
  google_cancelled: 'Google sign-in was cancelled.',
  google_state: 'Google sign-in expired or was started in another tab. Please try again.',
  google_failed: 'Google sign-in did not complete. Please try again.',
  google_email_unverified: 'Your Google account email is not verified with Google, so it cannot be used to sign in.',
  google_conflict: 'This email address belongs to a FINDWISEO account that is linked to a different Google account.',
  account_suspended: 'This account is suspended. Contact us through the contact page.',
  google_unavailable: 'Google sign-in is not available right now. Use your email and password.',
};
export const googleErrorMessage = (code) => (code ? GOOGLE_ERRORS[code] || 'Sign-in did not complete. Please try again.' : '');
