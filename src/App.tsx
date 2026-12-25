import { useCallback, useEffect, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import { ensureUserAccount } from './lib/store.ts';
import type { AppPage, AuthUser, BillDetail } from './types.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Layout } from './components/Layout.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { NewBillPage } from './pages/NewBillPage.tsx';
import { BillsPage } from './pages/BillsPage.tsx';
import { CustomersPage } from './pages/CustomersPage.tsx';
import { RatesPage } from './pages/RatesPage.tsx';
import { StaffPage } from './pages/StaffPage.tsx';
import { BillDetailModal } from './pages/BillDetailModal.tsx';
import { QrPaymentModal } from './components/QrPaymentModal.tsx';

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [openBillId, setOpenBillId] = useState<string | null>(null);
  const [showQuickQr, setShowQuickQr] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      const msg = err instanceof Error ? err.message : 'Unable to finish Google sign-in.';
      setAuthError(msg);
    });

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setOpenBillId(null);
        setBooting(false);
        return;
      }

      setAuthError(null);
      ensureUserAccount(fbUser)
        .then((account) => {
          setUser(account);
        })
        .catch((err) => {
          let readable = err instanceof Error ? err.message : 'Could not load your account profile.';
          try {
            const parsed = JSON.parse(readable) as { error?: string };
            if (parsed && typeof parsed.error === 'string') {
              readable = parsed.error;
            }
          } catch {
            // Keep plain message
          }
          setAuthError(`Sign-in succeeded, but loading your account failed: ${readable}`);
          setUser(null);
        })
        .finally(() => {
          setBooting(false);
        });
    });

    return () => unsubscribe();
  }, [notify]);

  async function handleLogout() {
    try {
      await signOut(auth);
    } catch {
      // Proceed cleanly
    }
    setUser(null);
    setAuthError(null);
    setOpenBillId(null);
    setActivePage('dashboard');
  }

  function handleBillCreated(bill: BillDetail) {
    setRefreshTick((t) => t + 1);
    setActivePage('bills');
    setOpenBillId(bill.id);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F6F6F4] flex items-center justify-center text-sm text-[#52525B]">
        Loading New Express Dry Cleaning…
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        externalError={authError}
        onClearExternalError={() => setAuthError(null)}
      />
    );
  }

  if (user.status !== 'active') {
    return (
      <AuthScreen
        pendingUser={user}
        externalError={authError}
        onClearExternalError={() => setAuthError(null)}
        onLogoutPending={() => void handleLogout()}
      />
    );
  }

  return (
    <>
      <Layout
        activePage={activePage}
        onNavigate={(page) => {
          if (page === 'staff' && user.role !== 'owner') return;
          setActivePage(page);
        }}
        user={user}
        onLogout={() => void handleLogout()}
      >
        {activePage === 'dashboard' ? (
          <DashboardPage
            onNavigate={setActivePage}
            onOpenBill={setOpenBillId}
            onOpenQr={() => setShowQuickQr(true)}
            refreshTick={refreshTick}
          />
        ) : null}

        {activePage === 'new-bill' ? (
          <NewBillPage
            currentUser={user}
            onBillCreated={handleBillCreated}
            onNotify={notify}
          />
        ) : null}

        {activePage === 'bills' ? (
          <BillsPage
            onNavigate={setActivePage}
            onOpenBill={setOpenBillId}
            refreshTick={refreshTick}
            onNotify={notify}
          />
        ) : null}

        {activePage === 'customers' ? (
          <CustomersPage
            currentUser={user}
            onOpenBill={setOpenBillId}
            onNotify={notify}
          />
        ) : null}

        {activePage === 'rates' ? (
          <RatesPage currentUser={user} onNotify={notify} />
        ) : null}

        {activePage === 'staff' && user.role === 'owner' ? (
          <StaffPage currentUser={user} onNotify={notify} />
        ) : null}
      </Layout>

      <BillDetailModal
        billId={openBillId}
        currentUser={user}
        onClose={() => setOpenBillId(null)}
        onBillUpdated={() => setRefreshTick((t) => t + 1)}
        onNotify={notify}
      />

      <QrPaymentModal
        open={showQuickQr}
        onClose={() => setShowQuickQr(false)}
      />

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 text-sm font-medium rounded-lg shadow-lg border transition-opacity ${
            toast.type === 'error'
              ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
              : 'bg-[#18181B] text-white border-[#27272A]'
          }`}
        >
          {toast.message}
        </div>
      ) : null}
    </>
  );
}
