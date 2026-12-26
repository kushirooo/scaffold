'use client';

import { useMemo, useState } from 'react';
import { LayoutGrid, List, Package, Plus, Search, X } from 'lucide-react';
import AssignEquipmentDialog from '@/components/equipment/assign-equipment-dialog';
import AssignmentHistoryDialog from '@/components/equipment/assignment-history-dialog';
import EquipmentCard from '@/components/equipment/equipment-card';
import EquipmentFormDialog from '@/components/equipment/equipment-form-dialog';
import EquipmentStatusDialog, {
  type EquipmentStatusTarget,
} from '@/components/equipment/equipment-status-dialog';
import EquipmentSummaryCards from '@/components/equipment/equipment-summary-cards';
import EquipmentTable from '@/components/equipment/equipment-table';
import EquipmentTypeManagerDialog from '@/components/equipment/equipment-type-manager-dialog';
import StatusHistoryDialog from '@/components/equipment/status-history-dialog';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  Message,
  PageHeader,
  Segmented,
  Select,
  SkeletonRows,
  linkClasses,
  pageContainerClasses,
  sectionTitleClasses,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { cx } from '@/lib/cx';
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
    <EmptyState
      icon={<Package aria-hidden="true" />}
      title={loadError ? 'Equipment Data Unavailable' : 'No Equipment Found'}
      description={
        loadError
          ? 'Equipment could not be loaded. Try again.'
          : hasFilters
            ? 'Try changing your search or filters.'
            : decommissionedInView > 0
              ? 'All remaining equipment records are decommissioned. Select Show above to view them.'
              : 'Add your first equipment item to start building the inventory.'
      }
      action={
        loadError ? undefined : hasFilters ? (
          <Button variant="secondary" onClick={resetFilters}>
            Reset Filters
          </Button>
        ) : decommissionedInView > 0 ? undefined : (
          <Button icon={<Plus aria-hidden="true" />} onClick={openCreateDialog}>
            New Equipment
          </Button>
        )
      }
    />
  );

  const inlineLinkClasses = `font-semibold ${linkClasses}`;

  return (
    <main className={pageContainerClasses}>
      <PageHeader
        title="Equipment"
        description="Manage company equipment, availability and inventory records."
        actions={
          <>
            <Button variant="secondary" onClick={types.openTypeManager}>
              Manage Types
            </Button>
            <Button icon={<Plus aria-hidden="true" />} onClick={openCreateDialog}>
              New Equipment
            </Button>
          </>
        }
      />

      {successMessage && (
        <Message
          tone="success"
          className="mb-6"
          action={
            <IconButton
              label="Dismiss success message"
              onClick={() => setSuccessMessage(null)}
              className="-my-2 -mr-2"
            >
              <X aria-hidden="true" />
            </IconButton>
          }
        >
          {successMessage}
        </Message>
      )}

      <EquipmentSummaryCards totals={totals} />

      <Card>
        <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <h2 className={sectionTitleClasses}>Equipment Inventory</h2>
            <p className="mt-1 text-sm text-muted">
              {loading
                ? 'Loading equipment…'
                : `${filteredItems.length} equipment ${filteredItems.length === 1 ? 'item' : 'items'} match your filters.`}
            </p>

            {!loading && (
              <p className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted">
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
                      className={cx('ml-1', inlineLinkClasses)}
                    >
                      Show
                    </button>
                  </>
                )}

                {showDecommissioned && statusFilter !== 'DECOMMISSIONED' && (
                  <button
                    type="button"
                    onClick={() => setShowDecommissioned(false)}
                    className={cx('ml-1', inlineLinkClasses)}
                  >
                    Hide
                  </button>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
            <Segmented
              label="Equipment display mode"
              value={viewMode}
              onChange={setViewMode}
              className="w-fit"
              options={[
                {
                  value: 'table',
                  label: null,
                  icon: <List aria-hidden="true" />,
                  ariaLabel: 'Table view',
                },
                {
                  value: 'cards',
                  label: null,
                  icon: <LayoutGrid aria-hidden="true" />,
                  ariaLabel: 'Card view',
                },
              ]}
            />

            <label className="relative block min-w-0 sm:w-64">
              <span className="sr-only">Search equipment</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted"
              />
              <Input
                type="search"
                fieldSize="compact"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search equipment…"
                className="pl-11"
              />
            </label>

            <label className="block sm:w-44">
              <span className="sr-only">Filter by status</span>
              <Select
                fieldSize="compact"
                value={statusFilter}
                onChange={(event) => {
                  setLoading(true);
                  setShowDecommissioned(false);
                  setStatusFilter(event.target.value as StatusFilter);
                }}
              >
                <option value={ALL_STATUSES}>All Statuses</option>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </label>

            <label className="block sm:w-48">
              <span className="sr-only">Filter by equipment type</span>
              <Select
                fieldSize="compact"
                value={typeFilter}
                onChange={(event) => {
                  setLoading(true);
                  setTypeFilter(event.target.value);
                }}
              >
                <option value={ALL_TYPES}>All Types</option>
                {typeOptions.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </label>

            {hasFilters && (
              <Button variant="ghost" size="compact" onClick={resetFilters}>
                Reset
              </Button>
            )}
          </div>
        </div>

        {loadError && (
          <Message
            tone="error"
            title="Unable to load equipment"
            className="mb-6"
            action={
              <Button
                variant="secondary"
                size="compact"
                onClick={() => {
                  reload();
                }}
              >
                Try Again
              </Button>
            }
          >
            {loadError}
          </Message>
        )}

        {loading ? (
          <SkeletonRows label="Loading equipment inventory…" rows={5} />
        ) : filteredItems.length === 0 ? (
          emptyState
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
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
      </Card>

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
