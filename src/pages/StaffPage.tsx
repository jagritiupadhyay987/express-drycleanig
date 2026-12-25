import { useEffect, useState } from 'react';
import { Check, Ban, Shield } from 'lucide-react';
import { fetchStaffUsers, updateStaffUser } from '../lib/store.ts';
import type { AccountStatus, AuthUser } from '../types.ts';

interface StaffPageProps {
  currentUser: AuthUser;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function StaffPage({ currentUser, onNotify }: StaffPageProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function loadUsers() {
    setLoading(true);
    try {
      const list = await fetchStaffUsers();
      setUsers(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load staff accounts.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  async function handleUpdateStatus(u: AuthUser, nextStatus: AccountStatus) {
    setUpdatingId(u.id);
    try {
      await updateStaffUser(u.id, { status: nextStatus });
      onNotify(`${u.fullName} marked ${nextStatus}.`, 'success');
      void loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update account.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleToggleRole(u: AuthUser) {
    setUpdatingId(u.id);
    const nextRole = u.role === 'owner' ? 'staff' : 'owner';
    try {
      await updateStaffUser(u.id, { role: nextRole });
      onNotify(`${u.fullName} updated to ${nextRole}.`, 'success');
      void loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update role.', 'error');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Staff Accounts</h1>
        <p className="text-sm text-[#52525B] mt-0.5">
          Ask staff members to sign in once with Google, then approve or manage their access here.
        </p>
      </div>

      <div className="bg-white border border-[#E4E4E7] rounded-xl overflow-hidden">
        {loading && users.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#71717A]">Loading accounts…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-xs text-[#52525B]">
                  <th className="py-2.5 px-4 text-left font-semibold">Name</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Google Email</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Role</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Status</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const busy = updatingId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#FAFAFA]">
                      <td className="py-3 px-4 font-medium text-[#18181B]">{u.fullName}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#52525B]">{u.email}</td>
                      <td className="py-3 px-4 text-xs text-[#3F3F46] capitalize">{u.role}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-[#15803D]'
                              : u.status === 'pending'
                                ? 'text-[#B45309]'
                                : 'text-[#71717A]'
                          }
                        >
                          {u.status === 'active'
                            ? 'Active'
                            : u.status === 'pending'
                              ? 'Pending Approval'
                              : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {!isSelf ? (
                          <>
                            {u.status !== 'active' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateStatus(u, 'active')}
                                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-md"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateStatus(u, 'disabled')}
                                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-60 rounded-md"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Disable</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleRole(u)}
                              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#3F3F46] bg-[#F4F4F5] hover:bg-[#E4E4E7] disabled:opacity-60 rounded-md"
                            >
                              <Shield className="w-3.5 h-3.5" />
                              <span>{u.role === 'owner' ? 'Make Staff' : 'Make Owner'}</span>
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-[#71717A]">You</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
