import { useState } from 'react';
import { signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { LogOut, Clock, ShieldCheck, ExternalLink, Copy, Check } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';
import { BUSINESS_INFO, type AuthUser, type BillDetail } from '../types.ts';
import { BillBookPreview } from './BillBookPreview.tsx';

interface AuthScreenProps {
  pendingUser?: AuthUser | null;
  externalError?: string | null;
  onClearExternalError?: () => void;
  onLogoutPending?: () => void;
}

const SAMPLE_PREVIEW_BILL: BillDetail = {
  id: '10203',
  billNumber: 10203,
  customerId: '9800000000',
  customerName: 'Sample Customer',
  customerMobile: '98XXXXXXXX',
  customerAddress: 'South City-I, Gurugram',
  billDate: '2026-12-24',
  deliveryDate: '2026-12-26',
  deliverySlot: '',
  subtotal: 600,
  discountType: 'amount',
  discountValue: 0,
  discountAmount: 0,
  totalAmount: 600,
  amountPaid: 300,
  balanceDue: 300,
  paymentStatus: 'partial',
  orderStatus: 'processing',
  notes: '',
  itemCount: 3,
  createdByName: 'Owner',
  createdAt: '',
  items: [
    {
      serialNo: 1,
      garmentName: 'Suit (2 Piece)',
      serviceType: 'dry_clean',
      quantity: 1,
      rate: 280,
      amount: 280,
    },
    {
      serialNo: 2,
      garmentName: 'Shirt',
      serviceType: 'dry_clean',
      quantity: 2,
      rate: 70,
      amount: 140,
    },
    {
      serialNo: 3,
      garmentName: 'Saree (Plain / Cotton)',
      serviceType: 'dry_clean',
      quantity: 1,
      rate: 180,
      amount: 180,
    },
  ],
  payments: [],
};

function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|WhatsApp|Line|Snapchat|Twitter|LinkedInApp|\bwv\b/i.test(ua);
}

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}

function formatAuthError(err: unknown): { message: string; suggestRedirect: boolean } {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  const rawMessage = err instanceof Error ? err.message : 'Unable to sign in with Google.';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/popup-blocked':
      return {
        message: 'Your phone browser blocked the Google sign-in popup. Tap "Sign in without popup" below or allow popups for this site.',
        suggestRedirect: true,
      };
    case 'auth/popup-closed-by-user':
      return {
        message: 'The sign-in window closed before finishing. Try again or tap "Sign in without popup" below.',
        suggestRedirect: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        message: 'Sign-in was interrupted. Please tap Continue with Google once and wait for it to open.',
        suggestRedirect: true,
      };
    case 'auth/unauthorized-domain':
      return {
        message: `This web address (${host}) is not allowed for Google sign-in yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`,
        suggestRedirect: false,
      };
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return {
        message: 'This browser view does not support Google pop-up sign-in. Open this link in Chrome or Safari, or try "Sign in without popup" below.',
        suggestRedirect: true,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Network error while connecting to Google. Check your internet connection and try again.',
        suggestRedirect: false,
      };
    default:
      return {
        message: rawMessage,
        suggestRedirect: isMobileDevice(),
      };
  }
}

export function AuthScreen({
  pendingUser,
  externalError,
  onClearExternalError,
  onLogoutPending,
}: AuthScreenProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRedirectOption, setShowRedirectOption] = useState(isMobileDevice());
  const [copiedLink, setCopiedLink] = useState(false);

  const inApp = isInAppBrowser();
  const visibleError = error || externalError || null;

  async function handleGoogleSignIn() {
    setError(null);
    onClearExternalError?.();
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const formatted = formatAuthError(err);
      setError(formatted.message);
      if (formatted.suggestRedirect) {
        setShowRedirectOption(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleRedirectSignIn() {
    setError(null);
    onClearExternalError?.();
    setSubmitting(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const formatted = formatAuthError(err);
      setError(formatted.message);
      setSubmitting(false);
    }
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard may be restricted
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F6F4] flex flex-col lg:grid lg:grid-cols-12">
      {/* Left: Google Sign-In / Pending Approval */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E4E7]">
        <div>
          <img
            src="/assets/aistudio/new_express_logo_hd.png"
            alt={BUSINESS_INFO.name}
            referrerPolicy="no-referrer"
            className="h-14 sm:h-16 w-auto max-w-[260px] object-contain object-left"
          />
          <p className="text-xs text-[#71717A] mt-1.5">{BUSINESS_INFO.address}</p>
        </div>

        <div className="my-10 lg:my-0 max-w-sm w-full mx-auto lg:mx-0">
          {pendingUser ? (
            <div className="space-y-5">
              <div className="h-11 w-11 rounded-full bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
                  {pendingUser.status === 'disabled'
                    ? 'Account Disabled'
                    : 'Waiting for Owner Approval'}
                </h1>
                <p className="text-sm text-[#52525B] mt-2 leading-relaxed">
                  {pendingUser.status === 'disabled'
                    ? 'Your staff account has been disabled by the shop owner. Contact the owner if you need access restored.'
                    : 'Your Google account is signed in, but the shop owner needs to approve your staff access in Staff Accounts before you can view bills or create orders.'}
                </p>
              </div>
              <div className="p-3.5 bg-[#FAFAFA] border border-[#E4E4E7] rounded-lg text-xs space-y-1">
                <div className="font-semibold text-[#18181B]">{pendingUser.fullName}</div>
                <div className="font-mono text-[#52525B] break-all">{pendingUser.email}</div>
              </div>
              <button
                type="button"
                onClick={onLogoutPending}
                className="w-full h-11 px-5 flex items-center justify-center gap-2 text-sm font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out & Switch Account</span>
              </button>
            </div>
          ) : (
            <>
              <div className="mb-7">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
                  Owner & Staff Sign In
                </h1>
                <p className="text-sm text-[#52525B] mt-2 leading-relaxed">
                  Sign in with your Google account to create numbered bills, manage garment rates,
                  and store records permanently in the cloud.
                </p>
              </div>

              {inApp ? (
                <div className="mb-4 p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg space-y-2">
                  <p className="text-xs text-[#92400E] leading-relaxed">
                    Google sign-in is blocked inside in-app browsers (like WhatsApp or Instagram).
                    Copy this link and open it in <strong>Chrome</strong> or <strong>Safari</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-[#92400E] bg-white border border-[#FCD34D] rounded-md"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              ) : null}

              {visibleError ? (
                <div
                  role="alert"
                  className="mb-5 px-3.5 py-2.5 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg break-words"
                >
                  {visibleError}
                </div>
              ) : null}

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full h-12 px-5 flex items-center justify-center gap-3 text-sm font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:bg-[#F4F4F5] disabled:opacity-60 rounded-lg transition-colors shadow-xs"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{submitting ? 'Signing in…' : 'Continue with Google'}</span>
                </button>

                {showRedirectOption ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleGoogleRedirectSignIn()}
                    className="w-full h-11 px-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#3F3F46] bg-[#F4F4F5] hover:bg-[#E4E4E7] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Sign in without popup (Redirect)</span>
                  </button>
                ) : null}
              </div>

              <div className="mt-6 flex items-start gap-2 text-xs text-[#71717A] leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#52525B]" />
                <span>
                  On phones, use Chrome or Safari for Google sign-in. New staff accounts wait for
                  owner approval before accessing bills.
                </span>
              </div>
            </>
          )}
        </div>

        <div className="text-xs text-[#71717A] flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>Customer Care: {BUSINESS_INFO.phones.join(', ')}</span>
          <span aria-hidden="true">·</span>
          <span>{BUSINESS_INFO.tagline}</span>
        </div>
      </div>

      {/* Right: Authentic Paper Bill Book Preview */}
      <div className="hidden lg:flex lg:col-span-7 flex-col items-center justify-center p-10 bg-[#F4F3EF]">
        <div className="w-full max-w-[560px]">
          <div className="mb-4 flex items-center justify-between text-xs text-[#52525B]">
            <span className="font-semibold text-[#27272A]">Paper Bill Book Format</span>
            <span>Auto-numbered from #10203 · Printable A5 PDF</span>
          </div>
          <div className="shadow-sm">
            <BillBookPreview bill={SAMPLE_PREVIEW_BILL} compact />
          </div>
        </div>
      </div>
    </div>
  );
}
