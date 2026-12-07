'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, Save, Store as StoreIcon, UserCog } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  EmptyState,
  Field,
  Input,
  InlineError,
  PageHeader,
  Select,
  StatusBadge,
  TableSkeleton,
  Tabs,
  Textarea,
} from '@/components/ui';
import { formatDate } from '@/lib/utils';

interface SettingRow {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
}

interface StoreRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  status: string;
}

interface RoleRow {
  id: string;
  key: string;
  name: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  roles: Array<{ role: RoleRef }>;
  stores: Array<{ isDefault: boolean; store: { id: string; code: string; name: string } }>;
}

interface RoleRef {
  id: string;
  key: string;
  name: string;
}

const PUBLIC_KEYS = new Set([
  'business.name',
  'business.currency',
  'business.phone',
  'business.address',
  'ui.low_stock_threshold',
  'orders.cod_enabled',
  'orders.default_shipping_charge',
  'orders.default_packaging_charge',
]);

export default function SettingsPage() {
  const { me, can, refetch } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [tab, setTab] = React.useState('general');
  const [error, setError] = React.useState<string | null>(null);
  const [edits, setEdits] = React.useState<Record<string, string>>({});

  const [storeOpen, setStoreOpen] = React.useState(false);
  const [editingStore, setEditingStore] = React.useState<StoreRow | null>(null);
  const [storeForm, setStoreForm] = React.useState({ code: '', name: '', address: '', phone: '', status: 'ACTIVE' });

  const [userOpen, setUserOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserRow | null>(null);
  const [userForm, setUserForm] = React.useState({ name: '', email: '', phone: '', password: '', roleId: '', storeIds: [] as string[] });
  const [tempPassword, setTempPassword] = React.useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<SettingRow[]>('/settings'),
    enabled: can('settings.view'),
  });
  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: () => api.get<StoreRow[]>('/stores'),
    enabled: tab === 'stores' && can('settings.view'),
  });
  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: () => api.page<UserRow>('/users', { pageSize: 50 }),
    enabled: tab === 'users' && can('user.view'),
  });
  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get<RoleRow[]>('/roles'),
    enabled: tab === 'users' && can('user.view'),
  });

  const saveSettings = useMutation({
    mutationFn: () =>
      api.put('/settings/bulk', {
        items: Object.entries(edits).map(([key, raw]) => ({ key, value: parseValue(raw) })),
      }),
    onSuccess: async () => {
      push('Settings saved', 'success');
      setEdits({});
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
      await refetch();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const saveStore = useMutation({
    mutationFn: () =>
      editingStore
        ? api.patch(`/stores/${editingStore.id}`, {
            name: storeForm.name,
            address: storeForm.address || null,
            phone: storeForm.phone || null,
            status: storeForm.status,
          })
        : api.post('/stores', { code: storeForm.code, name: storeForm.name, address: storeForm.address || undefined, phone: storeForm.phone || undefined }),
    onSuccess: async () => {
      push(editingStore ? 'Store updated' : 'Store created', 'success');
      setStoreOpen(false);
      setEditingStore(null);
      setStoreForm({ code: '', name: '', address: '', phone: '', status: 'ACTIVE' });
      await queryClient.invalidateQueries({ queryKey: ['stores'] });
      await refetch();
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const saveUser = useMutation({
    mutationFn: () =>
      editingUser
        ? api.patch(`/users/${editingUser.id}`, {
            name: userForm.name,
            phone: userForm.phone || null,
            email: userForm.email,
            roleIds: [userForm.roleId],
            storeIds: userForm.storeIds,
          })
        : api.post('/users', {
            name: userForm.name,
            email: userForm.email,
            phone: userForm.phone || undefined,
            password: userForm.password,
            roleIds: [userForm.roleId],
            storeIds: userForm.storeIds,
          }),
    onSuccess: async () => {
      push(editingUser ? 'User updated' : 'User created', 'success');
      setUserOpen(false);
      setEditingUser(null);
      setUserForm({ name: '', email: '', phone: '', password: '', roleId: '', storeIds: [] });
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const userAction = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) => api.post(`/users/${id}/${path}`, body as Record<string, unknown> | undefined),
    onSuccess: async (result) => {
      const maybePassword = result && typeof result === 'object' && 'temporaryPassword' in result ? String((result as { temporaryPassword: string }).temporaryPassword) : null;
      setTempPassword(maybePassword);
      push('User updated', 'success');
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (!can('settings.view')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to view settings.</p>;
  }

  const settings = settingsQuery.data ?? [];
  const stores = storesQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const users = usersQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Business defaults, stores and user access"
        actions={
          <>
            {can('audit.view') ? (
              <Link href="/audit">
                <Button size="sm" variant="outline">Audit trail</Button>
              </Link>
            ) : null}
            {can('user.view') || can('role.manage') ? (
              <Link href="/roles">
                <Button size="sm" variant="outline">Roles</Button>
              </Link>
            ) : null}
            {tab === 'general' && Object.keys(edits).length && can('settings.manage') ? (
              <Button size="sm" loading={saveSettings.isPending} onClick={() => saveSettings.mutate()}>
                <Save className="h-4 w-4" /> Save {Object.keys(edits).length} changes
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs
        tabs={[
          { value: 'general', label: 'General' },
          { value: 'stores', label: 'Stores' },
          { value: 'users', label: 'Users' },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value);
          setError(null);
        }}
      />

      <InlineError message={error} />

      {tab === 'general' ? (
        <Card className="mt-3">
          <CardHeader>
            <CardTitle>System settings</CardTitle>
            <p className="text-xs text-muted-foreground">Values are JSON. Money strings and thresholds are validated by the API.</p>
          </CardHeader>
          {settingsQuery.isLoading ? (
            <TableSkeleton rows={6} cols={2} />
          ) : settings.length === 0 ? (
            <EmptyState title="No settings" description="Run the seed to create default settings." icon={<KeyRound className="h-5 w-5" />} />
          ) : (
            <CardContent className="space-y-3">
              {settings.map((setting) => {
                const editable = can('settings.manage') || PUBLIC_KEYS.has(setting.key);
                const raw = edits[setting.key] ?? JSON.stringify(setting.value);
                return (
                  <div key={setting.key} className="grid gap-2 border-t pt-3 first:border-0 first:pt-0 sm:grid-cols-[220px,1fr]">
                    <div>
                      <p className="font-mono text-xs font-medium">{setting.key}</p>
                      <p className="text-[11px] text-muted-foreground">{setting.description ?? 'No description'}</p>
                      <p className="text-[10px] text-muted-foreground">Updated {formatDate(setting.updatedAt)}</p>
                    </div>
                    <Input
                      value={raw}
                      disabled={!editable}
                      className="font-mono text-xs"
                      onChange={(event) => setEdits((current) => ({ ...current, [setting.key]: event.target.value }))}
                    />
                  </div>
                );
              })}
            </CardContent>
          )}
        </Card>
      ) : null}

      {tab === 'stores' ? (
        <Card className="mt-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Stores</CardTitle>
            {can('settings.manage') ? (
              <Button size="sm" onClick={() => setStoreOpen(true)}>
                <Plus className="h-4 w-4" /> New store
              </Button>
            ) : null}
          </CardHeader>
          {storesQuery.isLoading ? (
            <TableSkeleton rows={3} cols={4} />
          ) : stores.length === 0 ? (
            <EmptyState title="No stores" description="Create the physical and online stores." icon={<StoreIcon className="h-5 w-5" />} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th className="hide-mobile">Phone</th>
                    <th className="hide-mobile">Address</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {stores.map((store) => (
                    <tr key={store.id}>
                      <td className="font-mono text-xs">{store.code}</td>
                      <td>
                        {store.name}
                        {store.id === me?.activeStoreId ? <Badge className="ml-2" variant="primary">Active</Badge> : null}
                      </td>
                      <td className="hide-mobile text-xs">{store.phone ?? '—'}</td>
                      <td className="hide-mobile max-w-[260px] truncate text-xs text-muted-foreground">{store.address ?? '—'}</td>
                      <td><StatusBadge status={store.status} /></td>
                      <td className="text-right">
                        {can('settings.manage') ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingStore(store);
                              setStoreForm({ code: store.code, name: store.name, address: store.address ?? '', phone: store.phone ?? '', status: store.status });
                              setError(null);
                              setStoreOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'users' ? (
        <Card className="mt-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Users</CardTitle>
            {can('user.manage') ? (
              <Button size="sm" onClick={() => setUserOpen(true)}>
                <Plus className="h-4 w-4" /> New user
              </Button>
            ) : null}
          </CardHeader>
          {usersQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : users.length === 0 ? (
            <EmptyState title="No users" icon={<UserCog className="h-5 w-5" />} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Roles</th>
                    <th className="hide-mobile">Stores</th>
                    <th>Status</th>
                    <th className="hide-mobile">Last login</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <p className="font-medium">{user.name}</p>
                        <p className="text-[11px] text-muted-foreground">{user.email}</p>
                      </td>
                      <td className="text-xs">{user.roles.map((entry) => entry.role.name).join(', ')}</td>
                      <td className="hide-mobile text-xs">{user.stores.map((entry) => entry.store.code).join(', ')}</td>
                      <td>
                        <StatusBadge status={user.status} />
                        {user.mustChangePassword ? <p className="text-[10px] text-amber-600">Must change password</p> : null}
                      </td>
                      <td className="hide-mobile text-[11px] text-muted-foreground">{user.lastLoginAt ? formatDate(user.lastLoginAt, true) : 'Never'}</td>
                      <td className="text-right">
                        {can('user.manage') ? (
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => userAction.mutate({ id: user.id, path: 'status', body: { status: user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } })}
                            >
                              {user.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditingUser(user);
                                setUserForm({
                                  name: user.name,
                                  email: user.email,
                                  phone: user.phone ?? '',
                                  password: '',
                                  roleId: user.roles[0]?.role.id ?? '',
                                  storeIds: user.stores.map((entry) => entry.store.id),
                                });
                                setError(null);
                                setUserOpen(true);
                              }}
                            >
                              Edit
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => userAction.mutate({ id: user.id, path: 'reset-password', body: {} })}>
                              Reset
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      <Dialog open={storeOpen} onOpenChange={(open) => { setStoreOpen(open); if (!open) setEditingStore(null); }}>
        <DialogContent title={editingStore ? 'Edit store' : 'New store'}>
          <div className="space-y-3">
            <Field label="Code" hint="Uppercase letters, numbers, dash or underscore">
              <Input value={storeForm.code} disabled={Boolean(editingStore)} onChange={(event) => setStoreForm({ ...storeForm, code: event.target.value.toUpperCase() })} placeholder="DHAKA-02" />
            </Field>
            <Field label="Name">
              <Input value={storeForm.name} onChange={(event) => setStoreForm({ ...storeForm, name: event.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={storeForm.phone} onChange={(event) => setStoreForm({ ...storeForm, phone: event.target.value })} />
            </Field>
            <Field label="Address">
              <Textarea value={storeForm.address} onChange={(event) => setStoreForm({ ...storeForm, address: event.target.value })} />
            </Field>
            {editingStore ? (
              <Field label="Status">
                <Select value={storeForm.status} onChange={(event) => setStoreForm({ ...storeForm, status: event.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </Select>
              </Field>
            ) : null}
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStoreOpen(false)}>Cancel</Button>
              <Button loading={saveStore.isPending} disabled={(!editingStore && !/^[A-Z0-9_-]{2,30}$/.test(storeForm.code)) || storeForm.name.trim().length < 2} onClick={() => saveStore.mutate()}>
                {editingStore ? 'Save store' : 'Create store'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={userOpen} onOpenChange={(open) => { setUserOpen(open); if (!open) setEditingUser(null); }}>
        <DialogContent title={editingUser ? 'Edit user' : 'New user'} description="Passwords never appear in logs; the user must change it on first login.">
          <div className="space-y-3">
            <Field label="Name">
              <Input value={userForm.name} onChange={(event) => setUserForm({ ...userForm, name: event.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={userForm.email} onChange={(event) => setUserForm({ ...userForm, email: event.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={userForm.phone} onChange={(event) => setUserForm({ ...userForm, phone: event.target.value })} />
            </Field>
            {!editingUser ? (
              <Field label="Temporary password" hint="At least 10 characters with a letter and a digit">
                <Input type="text" value={userForm.password} onChange={(event) => setUserForm({ ...userForm, password: event.target.value })} />
              </Field>
            ) : null}
            <Field label="Role">
              <Select value={userForm.roleId} onChange={(event) => setUserForm({ ...userForm, roleId: event.target.value })}>
                <option value="">Select role…</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>{role.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Stores">
              <div className="space-y-1">
                {stores.map((store) => (
                  <label key={store.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={userForm.storeIds.includes(store.id)}
                      onChange={(event) =>
                        setUserForm((current) => ({
                          ...current,
                          storeIds: event.target.checked ? [...current.storeIds, store.id] : current.storeIds.filter((id) => id !== store.id),
                        }))
                      }
                    />
                    {store.name} ({store.code})
                  </label>
                ))}
              </div>
            </Field>
            <InlineError message={error} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setUserOpen(false)}>Cancel</Button>
              <Button
                loading={saveUser.isPending}
                disabled={!userForm.name || !userForm.email || (!editingUser && userForm.password.length < 10) || !userForm.roleId || userForm.storeIds.length === 0}
                onClick={() => saveUser.mutate()}
              >
                {editingUser ? 'Save user' : 'Create user'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(tempPassword)} onOpenChange={(open) => !open && setTempPassword(null)}>
        <DialogContent title="Temporary password" description="Share this once; it is not shown again.">
          <p className="rounded-xl bg-secondary p-3 text-center font-mono text-sm">{tempPassword}</p>
          <div className="mt-4 flex justify-end">
            <Button onClick={() => setTempPassword(null)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function parseValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}
