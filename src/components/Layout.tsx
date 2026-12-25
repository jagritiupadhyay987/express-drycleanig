import type { ReactNode } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  ReceiptText,
  Users,
  Tags,
  UserCog,
  LogOut,
} from 'lucide-react';
import { BUSINESS_INFO, type AppPage, type AuthUser } from '../types.ts';

interface LayoutProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  user: AuthUser;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  id: AppPage;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'new-bill', label: 'New Bill', mobileLabel: 'New', icon: FilePlus2 },
  { id: 'bills', label: 'All Bills', mobileLabel: 'Bills', icon: ReceiptText },
  { id: 'customers', label: 'Customers', mobileLabel: 'Clients', icon: Users },
  { id: 'rates', label: 'Rate List', mobileLabel: 'Rates', icon: Tags },
  { id: 'staff', label: 'Staff Accounts', mobileLabel: 'Staff', icon: UserCog, ownerOnly: true },
];

export function Layout({ activePage, onNavigate, user, onLogout, children }: LayoutProps) {
  const visibleNav = NAV_ITEMS.filter((item) => !item.ownerOnly || user.role === 'owner');
  const mobileNav = visibleNav.slice(0, 5);

  return (
    <div className="min-h-screen flex bg-[#F6F6F4] text-[#18181B]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-[#E4E4E7] z-20">
        <div className="px-4 py-4 border-b border-[#E4E4E7]">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/30 rounded"
          >
            <img
              src="/assets/aistudio/new_express_logo_hd.png"
              alt={BUSINESS_INFO.name}
              referrerPolicy="no-referrer"
              className="h-14 w-auto max-w-full object-contain object-left mix-blend-multiply"
            />
            <div className="text-[11px] text-[#71717A] mt-1">South City-I, Gurugram</div>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#FEF2F2] text-[#B91C1C] font-semibold'
                    : 'text-[#3F3F46] hover:bg-[#F4F4F5] hover:text-[#18181B] font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-[#E4E4E7]">
          <div className="mb-3">
            <div className="text-sm font-semibold text-[#18181B] truncate">{user.fullName}</div>
            <div className="text-xs text-[#71717A] flex items-center gap-1.5">
              <span>{user.role === 'owner' ? 'Owner' : 'Staff'}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{user.username}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 h-9 px-3 text-xs font-semibold text-[#3F3F46] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Mobile Compact Top Header */}
        <header className="lg:hidden sticky top-0 z-20 h-14 px-4 flex items-center justify-between gap-3 bg-white border-b border-[#E4E4E7]">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]/30 rounded"
          >
            <img
              src="/assets/aistudio/new_express_logo_hd.png"
              alt={BUSINESS_INFO.name}
              referrerPolicy="no-referrer"
              className="h-10 w-auto max-w-[180px] object-contain object-left mix-blend-multiply"
            />
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {user.role === 'owner' ? (
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                aria-label="Staff accounts"
                className={`h-9 w-9 flex items-center justify-center rounded-lg ${
                  activePage === 'staff'
                    ? 'bg-[#FEF2F2] text-[#B91C1C]'
                    : 'text-[#52525B] hover:bg-[#F4F4F5]'
                }`}
              >
                <UserCog className="w-4 h-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="h-9 w-9 flex items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F4F4F5]"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7 pb-24 lg:pb-10 max-w-[1220px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-[#E4E4E7] grid grid-cols-5 h-16"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#B91C1C] font-semibold' : 'text-[#52525B]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
