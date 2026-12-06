'use client';

import { useMemo, useState } from 'react';
import AssignEquipmentDialog from '@/components/equipment/assign-equipment-dialog';
import AssignmentHistoryDialog from '@/components/equipment/assignment-history-dialog';
import EquipmentCard from '@/components/equipment/equipment-card';
import EquipmentFormDialog from '@/components/equipment/equipment-form-dialog';
import { Icon } from '@/components/equipment/equipment-icons';
import EquipmentStatusDialog, {
  type EquipmentStatusTarget,
} from '@/components/equipment/equipment-status-dialog';
import EquipmentSummaryCards from '@/components/equipment/equipment-summary-cards';
import EquipmentTable from '@/components/equipment/equipment-table';
import EquipmentTypeManagerDialog from '@/components/equipment/equipment-type-manager-dialog';
import StatusHistoryDialog from '@/components/equipment/status-history-dialog';
import { ApiError } from '@/lib/api';
import { useSession } from '@/components/session-provider';
import {
  getErrorMessage,
  useEquipmentInventory,
} from '@/hooks/use-equipment-inventory';
import { useEquipmentTypes } from '@/hooks/use-equipment-types';
import { STATUS_OPTIONS } from '@/lib/equipment';
import {
  assignEquipment,
  createEquipment,
  updateEquipment,
  updateEquipmentStatus,
} from '@/services/equipmentService';
import type {
  CreateEquipmentAssignmentInput,
  CreateEquipmentInput,
  Equipment,
  EquipmentStatus,
} from '@/types/equipment';

const ALL_STATUSES = 'ALL';
const ALL_TYPES = 'ALL';

type StatusFilter = EquipmentStatus | typeof ALL_STATUSES;

export default function EquipmentDashboard() {
  const { user } = useSession();
  const userId = user?.id ?? null;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(ALL_STATUSES);
  const [showDecommissioned, setShowDecommissioned] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>(ALL_TYPES);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('cards');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const { inventory, loading, setLoading, loadError, reload } =
    useEquipmentInventory({
      status: statusFilter === ALL_STATUSES ? undefined : statusFilter,
      type: typeFilter === ALL_TYPES ? undefined : typeFilter,
    });

  const [createdType, setCreatedType] = useState<{ name: string } | null>(null);
  const types = useEquipmentTypes((created) =>
    setCreatedType({ name: created.name }),
  );
  const { loadEquipmentTypes } = types;

  const [dialogEquipment, setDialogEquipment] = useState<Equipment | null>(
    null,
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [assignEquipmentItem, setAssignEquipmentItem] =
    useState<Equipment | null>(null);
  const [assignmentHistoryItem, setAssignmentHistoryItem] =
    useState<Equipment | null>(null);
  const [statusHistoryItem, setStatusHistoryItem] = useState<Equipment | null>(
    null,
  );
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [statusEquipmentItem, setStatusEquipmentItem] =
    useState<Equipment | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const totals = useMemo(
    () =>
      inventory.summary.reduce(
        (result, item) => ({
          total: result.total + item.total,
          available: result.available + item.available,
          inUse: result.inUse + item.inUse,
          maintenance: result.maintenance + item.maintenance,
          decommissioned: result.decommissioned + (item.decommissioned ?? 0),
          items: result.items + (item.items ?? 0),
        }),
        {
          total: 0,
          available: 0,
          inUse: 0,
          maintenance: 0,
          decommissioned: 0,
          items: 0,
        },
      ),
    [inventory.summary],
  );

  const typeOptions = useMemo(
    () =>
      inventory.summary
        .map((item) => item.type)
        .sort((a, b) => a.localeCompare(b)),
    [inventory.summary],
  );

  const query = search.trim().toLowerCase();

  // Items matching the type filter (applied by the API) and the search text.
  const searchedItems = useMemo(
    () =>
      inventory.items.filter((item) => {
        if (!query) return true;
        const assignmentText = item.currentAssignment
          ? `${item.currentAssignment.projectName} ${item.currentAssignment.checkedOutByName}`
          : '';
        return `${item.name} ${item.type} ${item.location} ${assignmentText}`
          .toLowerCase()
          .includes(query);
      }),
    [inventory.items, query],
  );

  // Decommissioned records in the current type filter and search.
  const decommissionedInView = useMemo(
    () =>
      searchedItems.filter((item) => item.status === 'DECOMMISSIONED').length,
    [searchedItems],
  );

  const filteredItems = useMemo(
    () =>
      searchedItems.filter(
        (item) =>
          item.status !== 'DECOMMISSIONED' ||
          showDecommissioned ||
          statusFilter === 'DECOMMISSIONED',
      ),
    [searchedItems, showDecommissioned, statusFilter],
  );

  const hasFilters =
    search.trim() !== '' ||
    statusFilter !== ALL_STATUSES ||
    typeFilter !== ALL_TYPES ||
    showDecommissioned;

  const openCreateDialog = () => {
    setDialogEquipment(null);
    setFormError(null);
    setSuccessMessage(null);
    setDialogOpen(true);
    void loadEquipmentTypes();
  };

  const openEditDialog = (equipment: Equipment) => {
    setDialogEquipment(equipment);
    setFormError(null);
    setSuccessMessage(null);
    setDialogOpen(true);
    void loadEquipmentTypes();
  };

  const closeDialog = () => {
    if (submitting) return;
    setDialogOpen(false);
    setDialogEquipment(null);
    setFormError(null);
  };

  const handleSave = async (input: CreateEquipmentInput) => {
    setSubmitting(true);
    setFormError(null);
    setSuccessMessage(null);

    try {
      const result = dialogEquipment
        ? await updateEquipment(dialogEquipment.id, input)
        : await createEquipment(input);

      setDialogOpen(false);
      setDialogEquipment(null);
      setSuccessMessage(result.message);
      reload();
    } catch (error) {
      setFormError(getErrorMessage(error, 'Unable to save equipment.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openAssignDialog = (equipment: Equipment) => {
    setAssignError(null);
    setAssignEquipmentItem(equipment);
  };

  const handleAssign = async (input: CreateEquipmentAssignmentInput) => {
    if (!assignEquipmentItem) return;
    setAssignSubmitting(true);
    setAssignError(null);
    try {
      const result = await assignEquipment(assignEquipmentItem.id, input);
      setAssignEquipmentItem(null);
      setSuccessMessage(result.message);
      reload();
    } catch (error) {
      setAssignError(getErrorMessage(error, 'Unable to assign equipment.'));
      // Another manager may have taken the item: refresh the stale list.
      if (error instanceof ApiError && error.status === 409) reload();
    } finally {
      setAssignSubmitting(false);
    }
  };

  const openStatusDialog = (equipment: Equipment) => {
    setStatusError(null);
    setStatusEquipmentItem(equipment);
  };

  const handleStatusChange = async (
    status: EquipmentStatusTarget,
    notes?: string,
  ) => {
    if (!statusEquipmentItem) return;
    setStatusSubmitting(true);
    setStatusError(null);

    try {
      const result = await updateEquipmentStatus(
        statusEquipmentItem.id,
        status,
        notes,
      );
      setStatusEquipmentItem(null);
      setSuccessMessage(result.message);
      reload();
    } catch (error) {
      setStatusError(
        getErrorMessage(error, 'Unable to update equipment status.'),
      );
    } finally {
      setStatusSubmitting(false);
    }
  };

  const resetFilters = () => {
    // Only show the spinner when a new request will actually be made.
    if (statusFilter !== ALL_STATUSES || typeFilter !== ALL_TYPES) {
      setLoading(true);
    }
    setSearch('');
    setStatusFilter(ALL_STATUSES);
    setTypeFilter(ALL_TYPES);
    setShowDecommissioned(false);
  };

  const rowHandlers = {
    onAssign: openAssignDialog,
    onHistory: setAssignmentHistoryItem,
    onStatusHistory: setStatusHistoryItem,
    onStatus: openStatusDialog,
    onEdit: openEditDialog,
  };

  const emptyState = (
    <div className="flex min-h-[260px] flex-col items-center justify-center px-5 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <Icon name="box" className="h-6 w-6" />
      </div>

      <p className="mt-3 text-sm font-semibold text-slate-700">
        {loadError ? 'Equipment data is unavailable' : 'No equipment found'}
      </p>

      <p className="mt-1 max-w-md text-sm text-slate-500">
        {loadError
          ? 'Equipment could not be loaded. Try again.'
          : hasFilters
            ? 'Try changing your search or filters.'
            : decommissionedInView > 0
              ? 'All remaining equipment records are decommissioned. Select Show above to view them.'
              : 'Add your first equipment item to start building the inventory.'}
      </p>
    </div>
  );

  return (
    <main className="mx-auto min-h-screen max-w-7xl bg-canvas p-6 font-sans md:p-8">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#58779d]">
            Project Manager / Equipment
          </p>

          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Equipment Management
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Manage company equipment, availability and inventory records.
          </p>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={types.openTypeManager}
            className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Manage Types
          </button>

          <button
            type="button"
            onClick={openCreateDialog}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-navy px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-navy-raised"
          >
            <Icon name="plus" className="h-4 w-4" />
            Add Equipment
          </button>
        </div>
      </header>

      {successMessage && (
        <div
          className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          role="status"
        >
          <span>{successMessage}</span>
          <button
            type="button"
            aria-label="Dismiss success message"
            onClick={() => setSuccessMessage(null)}
            className="rounded p-1 hover:bg-emerald-100"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      )}

      <EquipmentSummaryCards totals={totals} />

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Equipment Inventory
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {loading
                ? 'Loading equipment…'
                : `${filteredItems.length} equipment ${filteredItems.length === 1 ? 'item' : 'items'} match your filters.`}
            </p>

            {!loading && (
              <p className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                {statusFilter === 'DECOMMISSIONED' ? (
                  'Showing decommissioned equipment'
                ) : showDecommissioned ? (
                  <>
                    Showing equipment including decommissioned items
                    <span>· {decommissionedInView} decommissioned</span>
                  </>
                ) : (
                  <>
                    Showing active equipment
                    <span>· {decommissionedInView} decommissioned hidden</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter(ALL_STATUSES);
                        setShowDecommissioned(true);
                      }}
                      className="ml-1 font-semibold text-brand-navy underline underline-offset-2 hover:text-brand-navy-raised"
                    >
                      Show
                    </button>
                  </>
                )}

                {showDecommissioned && statusFilter !== 'DECOMMISSIONED' && (
                  <button
                    type="button"
                    onClick={() => setShowDecommissioned(false)}
                    className="ml-1 font-semibold text-brand-navy underline underline-offset-2 hover:text-brand-navy-raised"
                  >
                    Hide
                  </button>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div
              role="group"
              aria-label="Equipment display mode"
              className="flex w-fit items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
            >
              <button
                type="button"
                title="Table view"
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                onClick={() => setViewMode('table')}
                className={`flex h-10 w-10 items-center justify-center rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy ${
                  viewMode === 'table'
                    ? 'bg-blue-50 text-brand-navy'
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-700'
                }`}
              >
                <Icon name="list" className="h-5 w-5" />
              </button>

              <button
                type="button"
                title="Card view"
                aria-label="Card view"
                aria-pressed={viewMode === 'cards'}
                onClick={() => setViewMode('cards')}
                className={`flex h-10 w-10 items-center justify-center rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy ${
                  viewMode === 'cards'
                    ? 'bg-blue-50 text-brand-navy'
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-700'
                }`}
              >
                <Icon name="grid" className="h-5 w-5" />
              </button>
            </div>
            <label className="relative block min-w-0 sm:w-64">
              <span className="sr-only">Search equipment</span>
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search equipment…"
                className="h-10 w-full rounded-full border border-slate-200 bg-white pl-9 pr-4 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand-navy"
              />
            </label>

            <label>
              <span className="sr-only">Filter by status</span>
              <select
                value={statusFilter}
                onChange={(event) => {
                  setLoading(true);
                  setShowDecommissioned(false);
                  setStatusFilter(event.target.value as StatusFilter);
                }}
                className="h-10 w-full rounded-full border border-slate-200 bg-white px-4 text-sm text-slate-700 outline-none focus:border-brand-navy sm:w-40"
              >
                <option value={ALL_STATUSES}>All statuses</option>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="sr-only">Filter by equipment type</span>
              <select
                value={typeFilter}
                onChange={(event) => {
                  setLoading(true);
                  setTypeFilter(event.target.value);
                }}
                className="h-10 w-full rounded-full border border-slate-200 bg-white px-4 text-sm text-slate-700 outline-none focus:border-brand-navy sm:w-48"
              >
                <option value={ALL_TYPES}>All equipment types</option>
                {typeOptions.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-10 rounded-full border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <div
            className="m-5 rounded-xl border border-red-200 bg-red-50 p-4"
            role="alert"
          >
            <p className="text-sm font-semibold text-red-900">
              Unable to load equipment
            </p>
            <p className="mt-1 text-sm text-red-800">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                reload();
              }}
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 transition hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 text-slate-400">
            <span className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-brand-navy" />
            <p className="text-sm">Loading equipment inventory…</p>
          </div>
        ) : filteredItems.length === 0 ? (
          emptyState
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item) => (
              <EquipmentCard
                key={item.id}
                item={item}
                userId={userId}
                {...rowHandlers}
              />
            ))}
          </div>
        ) : (
          <EquipmentTable
            items={filteredItems}
            userId={userId}
            {...rowHandlers}
          />
        )}
      </section>

      {dialogOpen && (
        <EquipmentFormDialog
          equipment={dialogEquipment}
          equipmentTypes={types.equipmentTypes}
          equipmentTypesLoading={types.equipmentTypesLoading}
          createdType={createdType}
          submitting={submitting}
          error={formError}
          onClose={closeDialog}
          onSave={handleSave}
          onManageTypes={types.openTypeManager}
        />
      )}

      {assignEquipmentItem && (
        <AssignEquipmentDialog
          equipment={assignEquipmentItem}
          submitting={assignSubmitting}
          submitError={assignError}
          onClose={() => {
            if (!assignSubmitting) setAssignEquipmentItem(null);
          }}
          onAssign={handleAssign}
        />
      )}

      {assignmentHistoryItem && (
        <AssignmentHistoryDialog
          equipmentId={assignmentHistoryItem.id}
          equipmentName={assignmentHistoryItem.name}
          onClose={() => setAssignmentHistoryItem(null)}
        />
      )}

      {statusHistoryItem && (
        <StatusHistoryDialog
          equipmentId={statusHistoryItem.id}
          equipmentName={statusHistoryItem.name}
          onClose={() => setStatusHistoryItem(null)}
        />
      )}

      {statusEquipmentItem && (
        <EquipmentStatusDialog
          equipment={statusEquipmentItem}
          submitting={statusSubmitting}
          error={statusError}
          onClose={() => {
            if (!statusSubmitting) setStatusEquipmentItem(null);
          }}
          onConfirm={handleStatusChange}
        />
      )}

      {types.typeManagerOpen && (
        <EquipmentTypeManagerDialog
          types={types.equipmentTypes}
          loading={types.equipmentTypesLoading}
          creating={types.creatingType}
          deletingTypeId={types.deletingTypeId}
          error={types.typeManagerError}
          successMessage={types.typeManagerSuccess}
          newTypeName={types.newTypeName}
          onNewTypeNameChange={types.setNewTypeName}
          onClose={types.closeTypeManager}
          onCreate={types.handleCreateType}
          onDelete={types.handleDeleteType}
        />
      )}
    </main>
  );
}
