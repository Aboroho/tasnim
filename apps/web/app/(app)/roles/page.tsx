'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/app/providers';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  EmptyState,
  Field,
  Input,
  InlineError,
  PageHeader,
  TableSkeleton,
  Textarea,
} from '@/components/ui';
import { titleCase } from '@/lib/utils';

interface PermissionRow {
  id: string;
  key: string;
  group: string;
  label: string;
  description: string | null;
}

interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

export default function RolesPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [error, setError] = React.useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RoleRow | null>(null);
  const [form, setForm] = React.useState<{ key: string; name: string; description: string; permissions: string[] }>({
    key: '',
    name: '',
    description: '',
    permissions: [],
  });

  const rolesQuery = useQuery({ queryKey: ['roles-page'], queryFn: () => api.get<RoleRow[]>('/roles') });
  const permissionsQuery = useQuery({ queryKey: ['permissions'], queryFn: () => api.get<PermissionRow[]>('/permissions') });

  const save = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/roles/${editing.id}`, {
            name: form.name,
            description: form.description || null,
            ...(editing.key === 'ADMIN' ? {} : { permissionKeys: form.permissions }),
          })
        : api.post('/roles', {
            key: form.key,
            name: form.name,
            description: form.description || undefined,
            permissionKeys: form.permissions,
          }),
    onSuccess: async () => {
      push(editing ? 'Role updated' : 'Role created', 'success');
      setDialogOpen(false);
      setEditing(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roles-page'] }),
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
      ]);
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  if (!can('user.view') && !can('role.manage')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to manage roles.</p>;
  }

  const roles = rolesQuery.data ?? [];
  const permissions = permissionsQuery.data ?? [];
  const groups = Array.from(new Set(permissions.map((permission) => permission.group))).sort();

  function openRole(role?: RoleRow) {
    setEditing(role ?? null);
    setForm(
      role
        ? { key: role.key, name: role.name, description: role.description ?? '', permissions: role.permissions }
        : { key: '', name: '', description: '', permissions: ['order.view'] },
    );
    setError(null);
    setDialogOpen(true);
  }

  const adminLocked = editing?.key === 'ADMIN';

  return (
    <div>
      <PageHeader
        title="Roles & permissions"
        subtitle="Least-privilege access templates assigned to staff accounts"
        actions={
          can('role.manage') ? (
            <Button size="sm" onClick={() => openRole()}>
              <Plus className="h-4 w-4" /> New role
            </Button>
          ) : null
        }
      />

      <InlineError message={error} />

      <div className="grid gap-3 lg:grid-cols-2">
        {rolesQuery.isLoading ? (
          <Card className="lg:col-span-2"><TableSkeleton rows={4} cols={3} /></Card>
        ) : roles.length === 0 ? (
          <Card className="lg:col-span-2"><EmptyState title="No roles" icon={<ShieldCheck className="h-5 w-5" />} /></Card>
        ) : (
          roles.map((role) => (
            <Card key={role.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 font-semibold">
                    {role.name}
                    {role.isSystem ? <Badge variant="outline">System</Badge> : null}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">{role.key}</p>
                  {role.description ? <p className="mt-1 text-xs text-muted-foreground">{role.description}</p> : null}
                </div>
                <div className="text-right">
                  <Badge variant="muted">{role.userCount} users</Badge>
                  <p className="mt-1 text-[11px] text-muted-foreground">{role.permissions.length} permissions</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {role.permissions.slice(0, 8).map((permission) => (
                  <Badge key={permission} variant="outline" className="text-[10px]">{permission}</Badge>
                ))}
                {role.permissions.length > 8 ? <Badge variant="muted" className="text-[10px]">+{role.permissions.length - 8}</Badge> : null}
              </div>
              {can('role.manage') ? (
                <div className="mt-3 flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => openRole(role)}>Edit role</Button>
                </div>
              ) : null}
            </Card>
          ))
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? `Edit ${editing.name}` : 'New role'}
          description={adminLocked ? 'ADMIN permissions are fixed by the system; only its name can change.' : 'Tick the permissions this role grants.'}
          className="max-w-2xl"
        >
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Role name">
                <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
              </Field>
              <Field label="Key" hint="Uppercase, immutable after creation">
                <Input
                  value={form.key}
                  disabled={Boolean(editing)}
                  placeholder="SALES_STAFF"
                  onChange={(event) => setForm({ ...form, key: event.target.value.toUpperCase() })}
                />
              </Field>
            </div>
            <Field label="Description">
              <Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </Field>

            <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border p-3">
              {permissionsQuery.isLoading ? (
                <TableSkeleton rows={4} cols={2} />
              ) : (
                groups.map((group) => (
                  <div key={group}>
                    <div className="mb-1 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titleCase(group)}</p>
                      <button
                        type="button"
                        className="text-[10px] text-primary hover:underline"
                        disabled={adminLocked}
                        onClick={() => {
                          const keys = permissions.filter((permission) => permission.group === group).map((permission) => permission.key);
                          const allSelected = keys.every((key) => form.permissions.includes(key));
                          setForm((current) => ({
                            ...current,
                            permissions: allSelected
                              ? current.permissions.filter((key) => !keys.includes(key))
                              : Array.from(new Set([...current.permissions, ...keys])),
                          }));
                        }}
                      >
                        toggle group
                      </button>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {permissions
                        .filter((permission) => permission.group === group)
                        .map((permission) => (
                          <label key={permission.key} className="flex items-start gap-2 text-xs">
                            <input
                              type="checkbox"
                              className="mt-0.5"
                              disabled={adminLocked}
                              checked={form.permissions.includes(permission.key)}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  permissions: event.target.checked
                                    ? [...current.permissions, permission.key]
                                    : current.permissions.filter((key) => key !== permission.key),
                                }))
                              }
                            />
                            <span>
                              {permission.label}
                              <span className="block font-mono text-[10px] text-muted-foreground">{permission.key}</span>
                            </span>
                          </label>
                        ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <InlineError message={error} />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">{form.permissions.length} permissions selected</p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
                <Button
                  loading={save.isPending}
                  disabled={form.name.trim().length < 2 || (!editing && !/^[A-Z][A-Z0-9_]*$/.test(form.key)) || (!adminLocked && form.permissions.length === 0)}
                  onClick={() => save.mutate()}
                >
                  Save role
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
