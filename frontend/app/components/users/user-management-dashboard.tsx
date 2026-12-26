'use client';


import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  Mail,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import { useSession } from '@/components/session-provider';
import UserToast, { type UserToastState } from '@/components/users/user-toast';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Message,
  PageHeader,
  Segmented,
  Select,
  SkeletonRows,
  pageContainerClasses,
  sectionTitleClasses,
  tableClasses,
} from '@/components/ui';
import { formatDate } from '@/lib/format';
import { ACCOUNT_STATUS_TONE, ROLE_TONE } from '@/lib/tones';
import {
  classifyUserApiError,
  createUserToast,
  mergeUserRecord,
  resendFailureToast,
  resendSuccessToast,
  toWelcomeToast,
} from '@/lib/user-admin';
import {
  createUser,
  deleteUser,
  getUsers,
  resendWelcomeEmail,
  setUserStatus,
  updateUser,
} from '@/lib/users-api';
import {
  SYSTEM_ROLES,
  USER_POSITIONS,
  type AccountStatus,
  type SystemRole,
  type UserInput,
  type UserRecord,
} from '@/types/users';

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; user: UserRecord }
  | { kind: 'view'; user: UserRecord }
  | { kind: 'delete'; user: UserRecord }
  | null;

type FormErrors = Partial<Record<keyof UserInput, string>>;

type ViewMode = 'table' | 'cards';
type AdminTab = 'users' | 'roles';

const EMPTY_FORM: UserInput = {
  name: '',
  email: '',
  password: '',
  position: USER_POSITIONS[0],
  yearsOfExperience: 0,
  role: 'Worker',
};
const PAGE_SIZE = 8;
const USERS_PATH = '/users';

const PERMISSIONS: { label: string; access: Record<SystemRole, boolean> }[] = [
  { label: 'View permitted projects', access: { Admin: true, 'Project Manager': true, Worker: true, Viewer: true } },
  { label: 'Create and edit projects', access: { Admin: true, 'Project Manager': true, Worker: false, Viewer: false } },
  { label: 'Assign team members', access: { Admin: true, 'Project Manager': true, Worker: false, Viewer: false } },
  { label: 'Manage user accounts', access: { Admin: true, 'Project Manager': false, Worker: false, Viewer: false } },
  { label: 'Change system roles', access: { Admin: true, 'Project Manager': false, Worker: false, Viewer: false } },
  { label: 'View project reports', access: { Admin: true, 'Project Manager': true, Worker: true, Viewer: true } },
];

function formatWhen(value: string | null) {
  return value ? formatDate(value) : 'Never';
}

const ERROR_ID = {
  name: 'user-name-error',
  email: 'user-email-error',
  password: 'user-password-error',
  position: 'user-position-error',
  yearsOfExperience: 'user-experience-error',
  role: 'user-role-error',
} as const;

export function UserManagementDashboard() {
  const router = useRouter();
  useSession();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [positionFilter, setPositionFilter] = useState('All positions');
  const [roleFilter, setRoleFilter] = useState('All roles');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [form, setForm] = useState<UserInput>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [rowActionId, setRowActionId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [toast, setToast] = useState<UserToastState | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const dismissToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((next: Omit<UserToastState, 'id'>) => {
    setToast({ ...next, id: `${Date.now()}-${Math.random()}` });
  }, []);
  const redirectToLogin = useCallback(
    () => router.replace(`/login?next=${encodeURIComponent(USERS_PATH)}`),
    [router],
  );

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setUsers(await getUsers());
    } catch (error) {
      const failure = classifyUserApiError(error);
      if (failure.kind === 'unauthorized') {
        redirectToLogin();
        return;
      }
      setLoadError(failure.message);
    } finally {
      setLoading(false);
    }
  }, [redirectToLogin]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadUsers(), 0);
    return () => window.clearTimeout(timeout);
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return users.filter((entry) => {
      const matchesQuery =
        !normalizedQuery ||
        `${entry.name} ${entry.email} ${entry.id}`.toLowerCase().includes(normalizedQuery);
      const matchesPosition =
        positionFilter === 'All positions' || entry.position === positionFilter;
      const matchesRole = roleFilter === 'All roles' || entry.role === roleFilter;
      const matchesStatus =
        statusFilter === 'All statuses' || entry.status === statusFilter;
      return matchesQuery && matchesPosition && matchesRole && matchesStatus;
    });
  }, [users, query, positionFilter, roleFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleUsers = filteredUsers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const activeCount = users.filter((entry) => entry.status === 'Active').length;
  const inactiveCount = users.length - activeCount;

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormErrors({});
    setDialog({ kind: 'create' });
  };

  const openEdit = (entry: UserRecord) => {
    setForm({
      name: entry.name,
      email: entry.email,
      password: '',
      position: entry.position,
      yearsOfExperience: entry.yearsOfExperience ?? 0,
      role: entry.role,
    });
    setFormErrors({});
    setDialog({ kind: 'edit', user: entry });
  };

  const validateForm = (editingUser?: UserRecord): boolean => {
    const errors: FormErrors = {};
    if (form.name.trim().length < 2) {
      errors.name = 'Enter a name with at least 2 characters.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!editingUser) {
      const passwordLength = form.password?.length ?? 0;
      if (passwordLength < 12) {
        errors.password = 'Use at least 12 characters for the password.';
      } else if (passwordLength > 1024) {
        errors.password = 'Password must not exceed 1024 characters.';
      }
    }
    const duplicate = users.some(
      (entry) =>
        entry.email.toLowerCase() === form.email.trim().toLowerCase() &&
        entry.id !== editingUser?.id,
    );
    if (duplicate) errors.email = 'This email address is already registered.';
    if (!form.position) errors.position = 'Select an employee position.';
    if (
      !Number.isInteger(form.yearsOfExperience) ||
      form.yearsOfExperience < 0 ||
      form.yearsOfExperience > 60
    ) {
      errors.yearsOfExperience = 'Experience must be a whole number between 0 and 60.';
    }
    if (!form.role) errors.role = 'Select a system role.';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveUser = async () => {
    if (submitting) return;
    const editingUser = dialog?.kind === 'edit' ? dialog.user : undefined;
    if (!validateForm(editingUser)) return;

    setSubmitting(true);
    try {
      if (editingUser) {
        const updated = await updateUser(editingUser.id, {
          ...form,
          name: form.name.trim(),
          email: form.email.trim(),
        });
        // The PATCH response omits the sessions include, so merge over the row
        // to keep the displayed lastActiveAt instead of flipping it to "Never".
        setUsers((current) =>
          current.map((entry) =>
            entry.id === updated.id ? mergeUserRecord(entry, updated) : entry,
          ),
        );
        setDialog(null);
        showToast({ kind: 'success', title: 'User details updated.' });
      } else {
        const created = await createUser({
          ...form,
          name: form.name.trim(),
          email: form.email.trim(),
        });
        setUsers((current) => [created, ...current]);
        setForm(EMPTY_FORM);
        setDialog(null);
        showToast(toWelcomeToast(createUserToast(created), () => handleResend(created)));
      }
    } catch (error) {
      const failure = classifyUserApiError(error);
      if (failure.kind === 'unauthorized') {
        redirectToLogin();
        return;
      }
      if (failure.kind === 'duplicate-email') {
        setFormErrors((current) => ({ ...current, email: failure.message }));
      } else {
        showToast({
          kind: 'error',
          title: editingUser ? 'Unable to update user.' : 'Unable to create user.',
          message: failure.message,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (entry: UserRecord) => {
    const nextStatus: AccountStatus =
      entry.status === 'Active' ? 'Inactive' : 'Active';
    setRowActionId(entry.id);
    try {
      const updated = await setUserStatus(entry.id, nextStatus);
      setUsers((current) =>
        current.map((row) =>
          row.id === updated.id ? mergeUserRecord(row, updated) : row,
        ),
      );
      showToast({
        kind: 'success',
        title: `Account ${nextStatus === 'Active' ? 'activated' : 'deactivated'}.`,
      });
    } catch (error) {
      const failure = classifyUserApiError(error);
      if (failure.kind === 'unauthorized') {
        redirectToLogin();
        return;
      }
      showToast({
        kind: 'error',
        title: 'Unable to update account status.',
        message: failure.message,
      });
    } finally {
      setRowActionId(null);
    }
  };

  const handleResend = async (target: UserRecord) => {
    setResendingId(target.id);
    try {
      await resendWelcomeEmail(target.id);
      showToast(toWelcomeToast(resendSuccessToast(target)));
    } catch (error) {
      const failure = classifyUserApiError(error);
      if (failure.kind === 'unauthorized') {
        redirectToLogin();
        return;
      }
      showToast(toWelcomeToast(resendFailureToast(failure), () => handleResend(target)));
    } finally {
      setResendingId(null);
    }
  };

  const handleDelete = async () => {
    if (dialog?.kind !== 'delete') return;
    const target = dialog.user;
    setRowActionId(target.id);
    try {
      await deleteUser(target.id);
      setUsers((current) => current.filter((entry) => entry.id !== target.id));
      setDialog(null);
      showToast({ kind: 'success', title: 'User account deleted.' });
    } catch (error) {
      const failure = classifyUserApiError(error);
      if (failure.kind === 'unauthorized') {
        redirectToLogin();
        return;
      }
      showToast({
        kind: 'error',
        title:
          failure.kind === 'owns-projects'
            ? 'Cannot delete this user.'
            : 'Unable to delete user account.',
        message: failure.message,
      });
    } finally {
      setRowActionId(null);
    }
  };

  const renderUserActions = (entry: UserRecord) => (
    <div className="flex items-center justify-end gap-1">
      <IconButton label={`View ${entry.name}`} onClick={() => setDialog({ kind: 'view', user: entry })}>
        <Eye aria-hidden="true" />
      </IconButton>
      <IconButton label={`Edit ${entry.name}`} onClick={() => openEdit(entry)}>
        <Pencil aria-hidden="true" />
      </IconButton>
      <IconButton
        label={`Resend welcome email to ${entry.name}`}
        onClick={() => void handleResend(entry)}
        disabled={resendingId === entry.id}
      >
        <Mail aria-hidden="true" />
      </IconButton>
      <IconButton
        label={`${entry.status === 'Active' ? 'Deactivate' : 'Reactivate'} ${entry.name}`}
        disabled={rowActionId === entry.id}
        onClick={() => void handleStatusChange(entry)}
      >
        {entry.status === 'Active' ? <Ban aria-hidden="true" /> : <UserCheck aria-hidden="true" />}
      </IconButton>
      <IconButton label={`Delete ${entry.name}`} onClick={() => setDialog({ kind: 'delete', user: entry })}>
        <Trash2 aria-hidden="true" />
      </IconButton>
    </div>
  );

  const renderUserCard = (entry: UserRecord) => (
    <Card as="article" key={entry.id} className="flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={entry.name} />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">{entry.name}</h3>
            <p className="truncate text-sm text-muted">{entry.email}</p>
          </div>
        </div>
        <Badge tone={ACCOUNT_STATUS_TONE[entry.status]}>{entry.status}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-divider pt-4">
        <DetailItem label="Position">{entry.position}</DetailItem>
        <DetailItem label="Experience">{entry.yearsOfExperience ?? 0} years</DetailItem>
        <DetailItem label="System Role">
          <Badge tone={ROLE_TONE} dot={false}>
            {entry.role}
          </Badge>
        </DetailItem>
        <DetailItem label="Last Active">
          <span className="font-mono tabular-nums">{formatWhen(entry.lastActiveAt)}</span>
        </DetailItem>
      </dl>
      <div className="mt-4 border-t border-divider pt-3">
        <p className="truncate font-mono text-xs text-muted">{entry.id}</p>
        <div className="mt-2">{renderUserActions(entry)}</div>
      </div>
    </Card>
  );

  const isFormDialog = dialog?.kind === 'create' || dialog?.kind === 'edit';
  const fieldError = (key: keyof UserInput) => formErrors[key];
  const describedBy = (key: keyof UserInput) => (formErrors[key] ? ERROR_ID[key] : undefined);

  return (
    <>
      <main className={pageContainerClasses}>
        <PageHeader
          title="Users"
          description="Manage employee access, account status and system roles across Raf Consult."
          actions={
            <>
              <Button
                variant="secondary"
                onClick={() => void loadUsers()}
                disabled={loading}
                icon={<RefreshCw aria-hidden="true" />}
              >
                Refresh
              </Button>
              <Button onClick={openCreate} icon={<Plus aria-hidden="true" />}>
                New User
              </Button>
            </>
          }
        />

        <Segmented
          label="User administration sections"
          value={activeTab}
          onChange={setActiveTab}
          className="mb-6"
          options={[
            { value: 'users', label: 'Users', icon: <Users aria-hidden="true" /> },
            { value: 'roles', label: 'Roles & Permissions', icon: <ShieldCheck aria-hidden="true" /> },
          ]}
        />

        {activeTab === 'users' ? (
          <div className="space-y-6">
            {loadError ? (
              <Message
                tone="error"
                title="Could not load users"
                action={
                  <Button variant="secondary" size="compact" onClick={() => void loadUsers()}>
                    Try Again
                  </Button>
                }
              >
                {loadError}
              </Message>
            ) : null}

            <section aria-label="User summary" className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Total Registered Users" value={users.length} icon={Users} />
              <StatCard label="Active Users" value={activeCount} icon={UserCheck} />
              <StatCard label="Inactive Users" value={inactiveCount} icon={UserX} />
              <StatCard label="System Roles" value={SYSTEM_ROLES.length} icon={ShieldCheck} />
            </section>

            <Card padded={false}>
              <div className="flex flex-col gap-4 p-6 xl:flex-row xl:items-center xl:justify-between">
                <div>
                  <h2 className={sectionTitleClasses}>Registered Users</h2>
                  <p className="mt-1 text-sm text-muted">
                    {filteredUsers.length} {filteredUsers.length === 1 ? 'account' : 'accounts'} match the current
                    filters
                  </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="relative min-w-0 sm:w-60">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted"
                    />
                    <Input
                      fieldSize="compact"
                      type="search"
                      value={query}
                      onChange={(event) => {
                        setPage(1);
                        setQuery(event.target.value);
                      }}
                      placeholder="Search name, email or ID"
                      aria-label="Search users"
                      className="pl-11 text-sm"
                    />
                  </div>
                  <Select
                    fieldSize="compact"
                    value={positionFilter}
                    onChange={(event) => {
                      setPage(1);
                      setPositionFilter(event.target.value);
                    }}
                    aria-label="Filter by position"
                    className="text-sm"
                    wrapperClassName="sm:w-44"
                  >
                    <option>All positions</option>
                    {USER_POSITIONS.map((position) => (
                      <option key={position}>{position}</option>
                    ))}
                  </Select>
                  <Select
                    fieldSize="compact"
                    value={roleFilter}
                    onChange={(event) => {
                      setPage(1);
                      setRoleFilter(event.target.value);
                    }}
                    aria-label="Filter by system role"
                    className="text-sm"
                    wrapperClassName="sm:w-40"
                  >
                    <option>All roles</option>
                    {SYSTEM_ROLES.map((role) => (
                      <option key={role}>{role}</option>
                    ))}
                  </Select>
                  <Select
                    fieldSize="compact"
                    value={statusFilter}
                    onChange={(event) => {
                      setPage(1);
                      setStatusFilter(event.target.value);
                    }}
                    aria-label="Filter by status"
                    className="text-sm"
                    wrapperClassName="sm:w-40"
                  >
                    <option>All statuses</option>
                    <option>Active</option>
                    <option>Inactive</option>
                  </Select>
                  <Segmented
                    label="Layout"
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'table', label: null, ariaLabel: 'Table view', icon: <List aria-hidden="true" /> },
                      { value: 'cards', label: null, ariaLabel: 'Card view', icon: <LayoutGrid aria-hidden="true" /> },
                    ]}
                  />
                </div>
              </div>

              {loading ? (
                <SkeletonRows label="Loading user accounts…" rows={5} className="px-6 pb-6" />
              ) : filteredUsers.length === 0 ? (
                <div className="px-6 pb-6">
                  <EmptyState
                    icon={<Users aria-hidden="true" />}
                    title="No Users Found"
                    description="Try changing your search or filters, or add a new employee account."
                    action={
                      <Button onClick={openCreate} icon={<Plus aria-hidden="true" />}>
                        New User
                      </Button>
                    }
                  />
                </div>
              ) : viewMode === 'table' ? (
                <div className="overflow-x-auto border-t border-outline">
                  <table className={`${tableClasses.table} min-w-[900px]`}>
                    <thead>
                      <tr className={tableClasses.headRow}>
                        <th scope="col" className={`${tableClasses.th} pl-6`}>Employee</th>
                        <th scope="col" className={tableClasses.th}>Position</th>
                        <th scope="col" className={tableClasses.th}>System Role</th>
                        <th scope="col" className={tableClasses.th}>Status</th>
                        <th scope="col" className={tableClasses.th}>Joined</th>
                        <th scope="col" className={tableClasses.th}>Last Active</th>
                        <th scope="col" className={`${tableClasses.th} pr-6 text-right`}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUsers.map((entry) => (
                        <tr key={entry.id} className={tableClasses.row}>
                          <td className={`${tableClasses.td} pl-6`}>
                            <div className="flex items-center gap-3">
                              <Avatar name={entry.name} size="sm" />
                              <div className="min-w-0">
                                <p className="max-w-48 truncate font-medium text-ink">{entry.name}</p>
                                <p className="max-w-48 truncate text-xs text-muted">{entry.email}</p>
                                <p className="mt-0.5 max-w-48 truncate font-mono text-xs text-muted" title={entry.id}>{entry.id}</p>
                              </div>
                            </div>
                          </td>
                          <td className={tableClasses.td}>
                            <p>{entry.position}</p>
                            <p className="mt-0.5 whitespace-nowrap text-xs text-muted">
                              <span className="font-mono tabular-nums">{entry.yearsOfExperience ?? 0}</span> years experience
                            </p>
                          </td>
                          <td className={tableClasses.td}>
                            <Badge tone={ROLE_TONE} dot={false}>
                              {entry.role}
                            </Badge>
                          </td>
                          <td className={tableClasses.td}>
                            <Badge tone={ACCOUNT_STATUS_TONE[entry.status]}>{entry.status}</Badge>
                          </td>
                          <td className={`${tableClasses.td} whitespace-nowrap font-mono tabular-nums`}>
                            {formatWhen(entry.joinedAt)}
                          </td>
                          <td className={`${tableClasses.td} whitespace-nowrap font-mono tabular-nums`}>
                            {formatWhen(entry.lastActiveAt)}
                          </td>
                          <td className={`${tableClasses.td} pr-6`}>{renderUserActions(entry)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 px-6 pb-6 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleUsers.map(renderUserCard)}
                </div>
              )}

              {!loading && filteredUsers.length > 0 ? (
                <div className="flex flex-col gap-3 border-t border-divider px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted">
                    Showing{' '}
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredUsers.length)}
                    </span>{' '}
                    of <span className="font-mono font-medium tabular-nums text-ink">{filteredUsers.length}</span> users
                  </p>
                  <div className="flex items-center gap-2">
                    <IconButton
                      variant="outline"
                      label="Previous page"
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft aria-hidden="true" />
                    </IconButton>
                    <span className="text-sm text-muted">
                      Page <strong className="font-mono font-medium tabular-nums text-ink">{currentPage}</strong> of{' '}
                      <span className="font-mono tabular-nums">{totalPages}</span>
                    </span>
                    <IconButton
                      variant="outline"
                      label="Next page"
                      onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                      disabled={currentPage === totalPages}
                    >
                      <ChevronRight aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              ) : null}
            </Card>
            <p className="text-center text-xs text-muted">Raf Consult · Internal user administration</p>
          </div>
        ) : (
          <Card padded={false}>
            <CardHeader
              title="Permission Matrix"
              description="The matrix below describes the intended UI access model for each system role."
              className="mb-0 p-6"
            />
            <div className="overflow-x-auto border-t border-outline">
              <table className={`${tableClasses.table} min-w-[680px]`}>
                <thead>
                  <tr className={tableClasses.headRow}>
                    <th scope="col" className={`${tableClasses.th} pl-6`}>Permission</th>
                    {SYSTEM_ROLES.map((role) => (
                      <th key={role} scope="col" className={`${tableClasses.th} text-center`}>
                        {role}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSIONS.map((permission) => (
                    <tr key={permission.label} className={tableClasses.row}>
                      <th scope="row" className={`${tableClasses.td} pl-6 font-medium text-ink`}>
                        {permission.label}
                      </th>
                      {SYSTEM_ROLES.map((role) => (
                        <td key={role} className={`${tableClasses.td} text-center`}>
                          {permission.access[role] ? (
                            <span
                              role="img"
                              aria-label="Allowed"
                              className="inline-flex size-6 items-center justify-center rounded-full bg-success-fill text-success-text"
                            >
                              <Check aria-hidden="true" className="size-4" />
                            </span>
                          ) : (
                            <span
                              role="img"
                              aria-label="Not allowed"
                              className="inline-flex size-6 items-center justify-center rounded-full bg-neutral-fill text-muted"
                            >
                              <Minus aria-hidden="true" className="size-4" />
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-divider p-6">
              <Message tone="warning" title="Important" role="status">
                This matrix is a visual guide only. No changes can be made here.
              </Message>
            </div>
          </Card>
        )}
      </main>

      {toast ? <UserToast toast={toast} onDismiss={dismissToast} /> : null}

      <Dialog

        closeOnScrim
        open={isFormDialog}
        onClose={() => {
          if (!submitting) setDialog(null);
        }}
        closeDisabled={submitting}
        titleId="user-form-title"
        title={dialog?.kind === 'edit' ? 'Edit User' : 'New User'}
        description="Employee information and application access are managed separately."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" form="user-form" loading={submitting}>
              {submitting
                ? dialog?.kind === 'create'
                  ? 'Creating…'
                  : 'Saving…'
                : dialog?.kind === 'create'
                  ? 'Create User'
                  : 'Save Changes'}
            </Button>
          </>
        }
      >
        {isFormDialog ? (
          <form
            id="user-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSaveUser();
            }}
            noValidate
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <Field
              label="Full Name"
              htmlFor="user-name"
              required
              error={fieldError('name')}
              errorId={ERROR_ID.name}
              className="sm:col-span-2"
            >
              <Input
                id="user-name"
                autoFocus
                required
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="e.g. John Smith"
                invalid={Boolean(formErrors.name)}
                aria-describedby={describedBy('name')}
              />
            </Field>
            <Field
              label="Email Address"
              htmlFor="user-email"
              required
              error={fieldError('email')}
              errorId={ERROR_ID.email}
              className="sm:col-span-2"
            >
              <Input
                id="user-email"
                type="email"
                required
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="name@rafconsult.my"
                autoComplete="email"
                invalid={Boolean(formErrors.email)}
                aria-describedby={describedBy('email')}
              />
            </Field>
            {dialog?.kind === 'create' ? (
              <Field
                label="Password"
                htmlFor="password"
                required
                error={fieldError('password')}
                errorId={ERROR_ID.password}
                className="sm:col-span-2"
              >
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={form.password ?? ''}
                    onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                    invalid={Boolean(formErrors.password)}
                    aria-describedby={describedBy('password')}
                    className="pr-14"
                  />
                  <IconButton
                    label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2"
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </IconButton>
                </div>
              </Field>
            ) : null}
            <Field
              label="Position"
              htmlFor="user-position"
              required
              error={fieldError('position')}
              errorId={ERROR_ID.position}
              className="sm:col-span-2"
            >
              <Select
                id="user-position"
                required
                value={form.position}
                onChange={(event) => setForm((current) => ({ ...current, position: event.target.value }))}
                invalid={Boolean(formErrors.position)}
                aria-describedby={describedBy('position')}
              >
                {USER_POSITIONS.map((position) => (
                  <option key={position} value={position}>
                    {position}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Years of Experience"
              htmlFor="user-experience"
              required
              error={fieldError('yearsOfExperience')}
              errorId={ERROR_ID.yearsOfExperience}
              hint="Total professional working experience in years."
              hintId="user-experience-hint"
            >
              <Input
                id="user-experience"
                type="number"
                min="0"
                max="60"
                step="1"
                required
                value={form.yearsOfExperience}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    yearsOfExperience: event.target.value === '' ? 0 : Number(event.target.value),
                  }))
                }
                placeholder="e.g. 5"
                invalid={Boolean(formErrors.yearsOfExperience)}
                aria-describedby={describedBy('yearsOfExperience') ?? 'user-experience-hint'}
              />
            </Field>
            <Field
              label="System Role"
              htmlFor="user-role"
              required
              error={fieldError('role')}
              errorId={ERROR_ID.role}
            >
              <Select
                id="user-role"
                required
                value={form.role}
                onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as SystemRole }))}
                invalid={Boolean(formErrors.role)}
                aria-describedby={describedBy('role')}
              >
                {SYSTEM_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </Select>
            </Field>
          </form>
        ) : null}
      </Dialog>

      <Dialog

        closeOnScrim
        open={dialog?.kind === 'view'}
        onClose={() => setDialog(null)}
        titleId="user-view-title"
        title="User Profile"
        description="Account information and access details"
        size="md"
        footer={
          dialog?.kind === 'view' ? (
            <>
              <Button
                variant="secondary"
                onClick={() => void handleResend(dialog.user)}
                loading={resendingId === dialog.user.id}
                icon={<Mail aria-hidden="true" />}
              >
                Resend Welcome Email
              </Button>
              <Button onClick={() => openEdit(dialog.user)} icon={<Pencil aria-hidden="true" />}>
                Edit User
              </Button>
            </>
          ) : null
        }
      >
        {dialog?.kind === 'view' ? (
          <>
            <div className="flex items-center gap-4">
              <Avatar name={dialog.user.name} size="lg" />
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-ink">{dialog.user.name}</h3>
                <p className="break-all text-sm text-muted">{dialog.user.email}</p>
                <p className="mt-1 font-mono text-xs text-muted">{dialog.user.id}</p>
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-divider pt-4 sm:grid-cols-2">
              <DetailItem label="Position">{dialog.user.position}</DetailItem>
              <DetailItem label="Years of Experience">{dialog.user.yearsOfExperience ?? 0} years</DetailItem>
              <DetailItem label="System Role">
                <Badge tone={ROLE_TONE} dot={false}>
                  {dialog.user.role}
                </Badge>
              </DetailItem>
              <DetailItem label="Account Status">
                <Badge tone={ACCOUNT_STATUS_TONE[dialog.user.status]}>{dialog.user.status}</Badge>
              </DetailItem>
              <DetailItem label="Joined Date">
                <span className="font-mono tabular-nums">{formatWhen(dialog.user.joinedAt)}</span>
              </DetailItem>
              <DetailItem label="Last Active">
                <span className="font-mono tabular-nums">{formatWhen(dialog.user.lastActiveAt)}</span>
              </DetailItem>
            </dl>
          </>
        ) : null}
      </Dialog>

      <Dialog

        closeOnScrim
        open={dialog?.kind === 'delete'}
        onClose={() => setDialog(null)}
        role="alertdialog"
        titleId="user-delete-title"
        title="Delete User Account?"
        description="This action cannot be undone."
        size="sm"
        footer={
          dialog?.kind === 'delete' ? (
            <>
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void handleDelete()} loading={rowActionId === dialog.user.id}>
                {rowActionId === dialog.user.id ? 'Deleting…' : 'Delete Account'}
              </Button>
            </>
          ) : null
        }
      >
        {dialog?.kind === 'delete' ? (
          <div className="text-sm text-body">
            <p className="font-semibold text-ink">{dialog.user.name}</p>
            <p className="mt-0.5 text-muted">{dialog.user.email}</p>
            <p className="mt-3">
              The account will be permanently removed from the system. Consider deactivating the account instead if
              access may be needed later. Accounts that still own projects cannot be deleted until those projects are
              reassigned or removed.
            </p>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-caps text-muted">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

function StatCard({ label, value, icon: StatIcon }: { label: string; value: number; icon: LucideIcon }) {
  return (
    <Card as="article">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{label}</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">{value}</p>
        </div>
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-navy/10 text-brand-navy"
        >
          <StatIcon className="size-5" aria-hidden="true" />
        </span>
      </div>
    </Card>
  );
}

export default UserManagementDashboard;
