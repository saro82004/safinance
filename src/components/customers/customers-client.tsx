'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Search, Eye, Pencil, UserX, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Customer } from '@/types/database';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge, statusBadgeVariant } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CustomerFormModal } from './customer-form-modal';
import { CustomerAvatar } from './customer-avatar';

export function CustomersClient({ initialCustomers }: { initialCustomers: Customer[] }) {
  const router = useRouter();
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<string>('all');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingCustomer, setEditingCustomer] = React.useState<Customer | null>(null);
  const [confirmAction, setConfirmAction] = React.useState<{
    type: 'deactivate' | 'delete';
    customer: Customer;
  } | null>(null);
  const [processing, setProcessing] = React.useState(false);

  React.useEffect(() => {
    setCustomers(initialCustomers);
  }, [initialCustomers]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q) ||
        c.mobile_number.toLowerCase().includes(q) ||
        (c.city ?? '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, statusFilter]);

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setProcessing(true);
    const supabase = createClient();

    try {
      if (confirmAction.type === 'deactivate') {
        const nextStatus = confirmAction.customer.status === 'active' ? 'inactive' : 'active';
        const { error } = await supabase
          .from('customers')
          .update({ status: nextStatus })
          .eq('id', confirmAction.customer.id);
        if (error) throw new Error(error.message);
        toast.success(`Customer marked as ${nextStatus}`);
      } else {
        const { error } = await supabase.rpc('delete_customer_safe', {
          p_customer_id: confirmAction.customer.id,
        });
        if (error) {
          throw new Error(error.message);
        }
        toast.success('Customer deleted');
      }
      setConfirmAction(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Customer Directory</h2>
          <p className="text-xs text-slate-500">
            Manage borrower profiles, KYC details, and private documents
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingCustomer(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Add Customer
        </Button>
      </div>

      {/* Search & Filter */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by name, customer ID, mobile, or city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="blacklisted">Blacklisted</option>
            </Select>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Try adjusting your search or add your first customer to start issuing loans."
          action={
            <Button
              onClick={() => {
                setEditingCustomer(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Customer
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Customer ID</th>
                  <th className="px-4 py-3 font-semibold">Full Name</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">City / District</th>
                  <th className="px-4 py-3 font-semibold">Registered</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-blue-700">
                      <Link href={`/customers/${c.id}`} className="hover:underline">
                        {c.customer_code}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <CustomerAvatar photoPath={c.photo_path} name={c.full_name} size="sm" />
                        <div>
                          <Link
                            href={`/customers/${c.id}`}
                            className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                          >
                            {c.full_name}
                          </Link>
                          {c.father_or_husband_name && (
                            <p className="text-[11px] text-slate-400">
                              S/O, W/O: {c.father_or_husband_name}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">{c.mobile_number}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {[c.city, c.district].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(c.registration_date)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(c.status)} className="capitalize">
                        {c.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/customers/${c.id}`}>
                          <Button variant="ghost" size="sm" title="View Details">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Edit Customer"
                          onClick={() => {
                            setEditingCustomer(c);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title={c.status === 'active' ? 'Deactivate' : 'Activate'}
                          onClick={() => setConfirmAction({ type: 'deactivate', customer: c })}
                        >
                          <UserX className="h-3.5 w-3.5 text-amber-600" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Delete Customer"
                          onClick={() => setConfirmAction({ type: 'delete', customer: c })}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <CustomerFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        customer={editingCustomer}
        onSuccess={() => router.refresh()}
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
        loading={processing}
        destructive={confirmAction?.type === 'delete'}
        title={
          confirmAction?.type === 'delete'
            ? `Delete ${confirmAction.customer.full_name}?`
            : `${confirmAction?.customer.status === 'active' ? 'Deactivate' : 'Activate'} ${
                confirmAction?.customer.full_name
              }?`
        }
        description={
          confirmAction?.type === 'delete'
            ? 'This permanently removes the customer and any completed/closed loan records. Customers with active or unpaid loans cannot be deleted.'
            : 'Changing customer status controls whether new loans can be issued to this customer.'
        }
        confirmLabel={confirmAction?.type === 'delete' ? 'Delete' : 'Confirm'}
      />
    </div>
  );
}
