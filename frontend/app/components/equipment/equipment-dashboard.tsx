'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api';
import AssignEquipmentDialog from '@/components/equipment/assign-equipment-dialog';
import AssignmentHistoryDialog from '@/components/equipment/assignment-history-dialog';
import StatusHistoryDialog from '@/components/equipment/status-history-dialog';
import EquipmentStatusDialog, {
  type EquipmentStatusTarget,
} from '@/components/equipment/equipment-status-dialog';
import {
  assignEquipment,
  createEquipment,
  createEquipmentType,
  deleteEquipmentType,
  fetchEquipment,
  fetchEquipmentTypes,
  updateEquipment,
  updateEquipmentStatus,
} from '@/services/equipmentService';

import type {
  CreateEquipmentAssignmentInput,
  CreateEquipmentInput,
  Equipment,
  EquipmentInventory,
  EquipmentStatus,
  EquipmentType,
} from '@/types/equipment';

const ALL_STATUSES = 'ALL';
const ALL_TYPES = 'ALL';

type StatusFilter = EquipmentStatus | typeof ALL_STATUSES;

const STATUS_OPTIONS: { value: EquipmentStatus; label: string }[] = [
  { value: 'AVAILABLE', label: 'Available' },
  { value: 'IN_USE', label: 'In Use' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'DECOMMISSIONED', label: 'Decommissioned' },
];

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/10';
const LABEL_CLASS =
  'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600';

function Icon({
  name,
  className = 'h-5 w-5',
}: {
  name:
    | 'box'
    | 'search'
    | 'plus'
    | 'edit'
    | 'pin'
    | 'calendar'
    | 'alert'
    | 'close'
    | 'assign'
    | 'history'
    | 'activity'
    | 'maintenance'
    | 'return'
    | 'available'
    | 'restore'
    | 'more'
    | 'grid'
    | 'list';
  className?: string;
}) {
  const common = {
    className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  const paths = {
    grid: (
  <>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
  </>
),

list: (
  <>
    <path d="M8 6h13M8 12h13M8 18h13" />
    <path d="M3 6h.01M3 12h.01M3 18h.01" />
  </>
),
    box: (
      <>
        <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
        <path d="m4.3 7.7 7.7 4.4 7.7-4.4M12 12.1V21M8 5.2l8 4.5" />
      </>
    ),

    search: (
      <>
        <circle cx="10.8" cy="10.8" r="6.8" />
        <path d="m16 16 4.5 4.5" />
      </>
    ),

    plus: <path d="M12 5v14M5 12h14" />,

    edit: (
      <>
        <path d="m14.5 5.5 4 4M4 20l4.2-.8L19 8.4a2.8 2.8 0 0 0-4-4L4.2 15.2 4 20Z" />
      </>
    ),

    pin: (
      <>
        <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
        <circle cx="12" cy="10" r="2.2" />
      </>
    ),

    calendar: (
      <>
        <rect x="3.5" y="5" width="17" height="16" rx="2" />
        <path d="M7.5 3v4M16.5 3v4M3.5 10h17" />
      </>
    ),

    alert: (
      <>
        <path d="M12 3 22 20H2L12 3Z" />
        <path d="M12 9v5M12 17.2h.01" />
      </>
    ),

    close: <path d="m6 6 12 12M18 6 6 18" />,

    assign: (
      <>
        <circle cx="9" cy="7" r="4" />
        <path d="M3 21v-2a6 6 0 0 1 12 0v2" />
        <path d="M19 8v6M22 11h-6" />
      </>
    ),

    history: (
      <>
        <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    activity: (
  <path d="M3 12h4l3-8 4 16 3-8h4" />
),

    maintenance: (
      <>
        <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4L15 12l-3-3 2.7-2.7Z" />
      </>
    ),

    return: (
      <>
        <path d="M9 14 4 9l5-5" />
        <path d="M4 9h10a6 6 0 0 1 6 6v3" />
      </>
    ),

    available: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 2.5 2.5L16 9" />
      </>
    ),

    restore: (
      <>
        <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
        <path d="M3 3v5h5" />
      </>
    ),

    more: (
      <>
        <circle cx="5" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="19" cy="12" r="1" />
      </>
    ),
  };

  return <svg {...common}>{paths[name]}</svg>;
}

function statusLabel(status: EquipmentStatus): string {
  return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

function statusClasses(status: EquipmentStatus): string {
  if (status === 'AVAILABLE') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (status === 'IN_USE') {
    return 'border-blue-200 bg-blue-50 text-blue-700';
  }
  if (status === 'DECOMMISSIONED') {
    return 'border-slate-300 bg-slate-100 text-slate-600';
  }
  return 'border-violet-200 bg-violet-50 text-violet-700';
}
type EquipmentActionIcon =
  | 'assign'
  | 'history'
  | 'activity'
  | 'maintenance'
  | 'return'
  | 'available'
  | 'restore'
  | 'edit';


interface EquipmentRowAction {
  ariaLabel: string;
  title: string;
  menuLabel: string;
  icon: EquipmentActionIcon;
  onClick: () => void;
}

function EquipmentRowActions({
  equipment,
  onAssign,
  onHistory,
  onStatusHistory,
  onStatus,
  onEdit,
}: {
  equipment: Equipment;
  onAssign: () => void;
  onHistory: () => void;
  onStatusHistory: () => void;
  onStatus: () => void;
  onEdit: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  const statusAction =
    equipment.status === 'DECOMMISSIONED'
      ? { label: 'Restore Equipment', icon: 'restore' as const }
      : equipment.status === 'IN_USE'
        ? { label: 'Return Equipment', icon: 'return' as const }
        : equipment.status === 'AVAILABLE'
          ? { label: 'Mark Maintenance', icon: 'maintenance' as const }
          : { label: 'Set Available', icon: 'available' as const };

  const actions: EquipmentRowAction[] = [
    ...(equipment.status === 'AVAILABLE'
      ? [
          {
            ariaLabel: `Assign ${equipment.name}`,
            title: `Assign ${equipment.name}`,
            menuLabel: 'Assign',
            icon: 'assign' as const,
            onClick: onAssign,
          },
        ]
      : []),

    {
      ariaLabel: `View assignment history for ${equipment.name}`,
      title: `View assignment history for ${equipment.name}`,
      menuLabel: 'History',
      icon: 'history',
      onClick: onHistory,
    },

    {
  ariaLabel: `View status history for ${equipment.name}`,
  title: `View status history for ${equipment.name}`,
  menuLabel: 'Status History',
  icon: 'activity',
  onClick: onStatusHistory,
},

    {
      ariaLabel: `${statusAction.label} for ${equipment.name}`,
      title: `${statusAction.label} for ${equipment.name}`,
      menuLabel: statusAction.label,
      icon: statusAction.icon,
      onClick: onStatus,
    },

    {
      ariaLabel: `Edit ${equipment.name}`,
      title: `Edit ${equipment.name}`,
      menuLabel: 'Edit',
      icon: 'edit',
      onClick: onEdit,
    },
  ];

  return (
    <div className="flex items-center justify-end">
      {/* Desktop and larger screens */}
      <div className="hidden items-center justify-end gap-1.5 lg:flex">
        {actions.map((action) => (
          <button
            key={action.ariaLabel}
            type="button"
            title={action.title}
            aria-label={action.ariaLabel}
            onClick={action.onClick}
            className="inline-flex h-10 w-10 min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2"
          >
            <Icon name={action.icon} className="h-4 w-4" />
          </button>
        ))}
      </div>

      {/* Narrow screens: overflow menu */}
      <div
        className="relative lg:hidden"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            event.currentTarget.querySelector('button')?.focus();
          }
        }}
      >
        <button
          type="button"
          title={`More actions for ${equipment.name}`}
          aria-label={`More actions for ${equipment.name}`}
          aria-expanded={menuOpen}
          aria-controls={`equipment-actions-${equipment.id}`}
          onClick={() => setMenuOpen((current) => !current)}
          className="inline-flex h-10 w-10 min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2"
        >
          <Icon name="more" className="h-5 w-5" />
        </button>

        {menuOpen && (
          <div
            id={`equipment-actions-${equipment.id}`}
            role="group"
            aria-label={`Actions for ${equipment.name}`}
            className="absolute right-0 top-full z-30 mt-2 min-w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
          >
            {actions.map((action) => (
              <button
                key={action.ariaLabel}
                type="button"
                title={action.title}
                aria-label={action.ariaLabel}
                onClick={() => {
                  setMenuOpen(false);
                  action.onClick();
                }}
                className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
              >
                <Icon name={action.icon} className="h-4 w-4 shrink-0" />
                <span>{action.menuLabel}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message || fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}

function getInventoryLoadError(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) {
    return 'The Equipment API is not available in the current backend yet. The backend needs the US07 equipment routes before this inventory can load.';
  }
  return getErrorMessage(error, 'Unable to load the equipment inventory.');
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'blue' | 'green' | 'amber' | 'purple' | 'gray';
}) {
  const tones = {
    blue: 'bg-blue-50 text-blue-700',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    purple: 'bg-violet-50 text-violet-700',
    gray: 'bg-slate-100 text-slate-600',
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-[#142b50]">{value}</p>
        </div>
        <div className={`flex h-11 w-11 items-center justify-center rounded-full ${tones[tone]}`}>
          <Icon name="box" className="h-5 w-5" />
        </div>
      </div>
    </article>
  );
}

function EquipmentFormDialog({
  equipment,
  equipmentTypes,
  equipmentTypesLoading,
  submitting,
  error,
  onClose,
  onSave,
  onManageTypes,
}: {
  equipment: Equipment | null;
  equipmentTypes: EquipmentType[];
  equipmentTypesLoading: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: CreateEquipmentInput) => Promise<void>;
  onManageTypes: () => void;
}) {
  const [name, setName] = useState(equipment?.name ?? '');
  const [type, setType] = useState(equipment?.type ?? '');
  const [location, setLocation] = useState(equipment?.location ?? '');
  const [quantity, setQuantity] = useState(String(equipment?.quantity ?? 1));
const [unitCost, setUnitCost] = useState(String(equipment?.unitCost ?? 0));
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);

  
     const input: CreateEquipmentInput = {
      name: name.trim(),
      type: type.trim(),
      location: location.trim(),
      quantity: Number(quantity),
      unitCost: Number(unitCost),
        };
  

    if (!input.name || !input.type || !input.location) {
      setValidationError('Complete all required fields before saving.');
      return;
    }

    if (
  !Number.isInteger(input.quantity) ||
  input.quantity < 1 ||
  input.quantity > 100000
) {
  setValidationError('Quantity must be between 1 and 100,000.');
  return;
}

if (
  !/^\d+(\.\d{1,2})?$/.test(unitCost.trim()) ||
  !Number.isFinite(input.unitCost) ||
  input.unitCost < 0 ||
  input.unitCost > 999999999999.99
) {
  setValidationError('Enter a valid non-negative cost with up to 2 decimal places.');
  return;
}

    await onSave(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        aria-labelledby="equipment-dialog-title"
        aria-modal="true"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
        role="dialog"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 id="equipment-dialog-title" className="text-xl font-semibold text-slate-900">
              {equipment ? 'Edit Equipment' : 'Add Equipment'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {equipment
                ? 'Update the equipment name, type or storage location.'
                : 'Register an individual equipment item in the company inventory.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close equipment form"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        {(error || validationError) && (
          <div
            className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            {validationError ?? error}
          </div>
        )}

        <form className="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
          <div>
            <label className={LABEL_CLASS} htmlFor="equipment-name">
              Equipment Name <span className="text-red-600">*</span>
            </label>
            <input
              id="equipment-name"
              className={INPUT_CLASS}
              type="text"
              autoFocus
              required
              maxLength={150}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Bosch GBH 2-28"
            />
            <p className="mt-1 text-right text-xs text-slate-400">{name.length}/150</p>
          </div>

          <div>
  <label className={LABEL_CLASS} htmlFor="equipment-type">
    Equipment Type <span className="text-red-600">*</span>
  </label>

  <select
    id="equipment-type"
    className={INPUT_CLASS}
    required
    value={type}
    disabled={equipmentTypesLoading || submitting}
    onChange={(event) => {
      const selectedValue = event.target.value;

      if (selectedValue === '__ADD_NEW_TYPE__') {
        onManageTypes();
        return;
      }

      setType(selectedValue);
    }}
  >
    <option value="" disabled>
      {equipmentTypesLoading
        ? 'Loading equipment types…'
        : 'Select equipment type'}
    </option>

    {equipmentTypes.map((equipmentType) => (
      <option key={equipmentType.id} value={equipmentType.name}>
        {equipmentType.name}
      </option>
    ))}

    <option value="__ADD_NEW_TYPE__">
      + Add new type
    </option>
  </select>

  <p className="mt-1 text-xs text-slate-500">
    Select an existing type or choose Add new type to create one.
  </p>
</div>

          <div>
            <label className={LABEL_CLASS} htmlFor="equipment-location">
              Storage Location <span className="text-red-600">*</span>
            </label>
            <input
              id="equipment-location"
              className={INPUT_CLASS}
              type="text"
              required
              maxLength={150}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="e.g. Yard A or Store Room A"
            />
            <p className="mt-1 text-right text-xs text-slate-400">{location.length}/150</p>
          </div>

            {/* Quantity and Unit Cost */}
<div className="grid grid-cols-1 gap-5 sm:grid-cols-2">

  {/* Quantity */}
  <div>
    <label className={LABEL_CLASS} htmlFor="equipment-quantity">
      Quantity <span className="text-red-600">*</span>
    </label>

    <input
      id="equipment-quantity"
      className={INPUT_CLASS}
      type="number"
      min="1"
      max="100000"
      step="1"
      required
      disabled={submitting || equipment?.status === 'IN_USE'}
      value={quantity}
      onChange={(event) => setQuantity(event.target.value)}
      placeholder="e.g. 5"
    />
  </div>

  {/* Cost Per Item */}
  <div>
    <label className={LABEL_CLASS} htmlFor="equipment-unit-cost">
      Cost Per Item (RM) <span className="text-red-600">*</span>
    </label>

    <input
      id="equipment-unit-cost"
      className={INPUT_CLASS}
      type="number"
      min="0"
      max="999999999999.99"
      step="0.01"
      required
      disabled={submitting || equipment?.status === 'IN_USE'}
      value={unitCost}
      onChange={(event) => setUnitCost(event.target.value)}
      placeholder="e.g. 1250.00"
    />
  </div>

</div>

{equipment?.status === 'IN_USE' && (
  <p className="text-xs text-amber-600">
    Quantity and unit cost cannot be changed while equipment is assigned.
  </p>
)}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-navy-raised disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Saving…' : equipment ? 'Save Changes' : 'Add Equipment'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

interface EquipmentTypeManagerDialogProps {
  types: EquipmentType[];
  loading: boolean;
  creating: boolean;
  deletingTypeId: string | null;
  error: string | null;
  successMessage: string | null;
  newTypeName: string;
  onNewTypeNameChange: (value: string) => void;
  onClose: () => void;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: (equipmentType: EquipmentType) => void;
}

function EquipmentTypeManagerDialog({
  types,
  loading,
  creating,
  deletingTypeId,
  error,
  successMessage,
  newTypeName,
  onNewTypeNameChange,
  onClose,
  onCreate,
  onDelete,
}: EquipmentTypeManagerDialogProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !creating && !deletingTypeId) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="equipment-types-title"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2
              id="equipment-types-title"
              className="text-xl font-semibold text-slate-900"
            >
              Manage Equipment Types
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Create and manage the available equipment categories.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close equipment types"
            disabled={creating || deletingTypeId !== null}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            {error}
          </div>
        )}

        {successMessage && (
          <div
            className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            role="status"
          >
            {successMessage}
          </div>
        )}

        <form onSubmit={onCreate} className="mb-6">
          <label
            htmlFor="new-equipment-type"
            className={LABEL_CLASS}
          >
            New Equipment Type
          </label>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="new-equipment-type"
              type="text"
              required
              maxLength={100}
              value={newTypeName}
              onChange={(event) => onNewTypeNameChange(event.target.value)}
              placeholder="e.g. Safety Gear"
              disabled={creating}
              className={INPUT_CLASS}
            />

            <button
              type="submit"
              disabled={creating || !newTypeName.trim()}
              className="shrink-0 rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-navy-raised disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? 'Adding…' : 'Add Type'}
            </button>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            Type names must be unique, regardless of uppercase or lowercase letters.
          </p>
        </form>

        <div className="border-t border-slate-100 pt-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Equipment Type List
            </h3>

            <span className="text-xs text-slate-500">
              {types.length} types
            </span>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading equipment types…
            </p>
          ) : types.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No equipment types found. Add your first type above.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {types.map((equipmentType) => (
                <div
                  key={equipmentType.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {equipmentType.name}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {equipmentType.usageCount}{' '}
                      {equipmentType.usageCount === 1 ? 'equipment item' : 'equipment items'}
                    </p>
                  </div>

                  {equipmentType.usageCount === 0 ? (
                    <button
                      type="button"
                      disabled={deletingTypeId !== null || creating}
                      onClick={() => onDelete(equipmentType)}
                      className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {deletingTypeId === equipmentType.id ? 'Deleting…' : 'Delete'}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
                      In Use
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-100 pt-5">
          <button
            type="button"
            disabled={creating || deletingTypeId !== null}
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}

export default function EquipmentDashboard() {
  const [inventory, setInventory] = useState<EquipmentInventory>({ items: [], summary: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(ALL_STATUSES);
  const [showDecommissioned, setShowDecommissioned] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>(ALL_TYPES);
  const [search, setSearch] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [equipmentTypes, setEquipmentTypes] = useState<EquipmentType[]>([]);
  const [equipmentTypesLoading, setEquipmentTypesLoading] = useState(false);
  const [typeManagerOpen, setTypeManagerOpen] = useState(false);
  const [typeManagerError, setTypeManagerError] = useState<string | null>(null);
  const [typeManagerSuccess, setTypeManagerSuccess] = useState<string | null>(null);
  const [newTypeName, setNewTypeName] = useState('');
  const [creatingType, setCreatingType] = useState(false);
  const [deletingTypeId, setDeletingTypeId] = useState<string | null>(null);
  const [dialogEquipment, setDialogEquipment] = useState<Equipment | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [assignEquipmentItem, setAssignEquipmentItem] = useState<Equipment | null>(null);
  const [assignmentHistoryItem, setAssignmentHistoryItem] = useState<Equipment | null>(null);
  const [statusHistoryItem, setStatusHistoryItem] = useState<Equipment | null>(null);
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [statusEquipmentItem, setStatusEquipmentItem] = useState<Equipment | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('cards');
  const loadEquipmentTypes = async () => {
  setEquipmentTypesLoading(true);
  setTypeManagerError(null);

  try {
    const result = await fetchEquipmentTypes();

    setEquipmentTypes(
      [...result].sort((a, b) => a.name.localeCompare(b.name)),
    );
  } catch (error) {
    console.error('Unable to load equipment types:', error);
    setTypeManagerError(
      getErrorMessage(error, 'Unable to load equipment types.'),
    );
  } finally {
    setEquipmentTypesLoading(false);
  }
};

const openTypeManager = () => {
  setTypeManagerOpen(true);
  setTypeManagerError(null);
  setTypeManagerSuccess(null);
  void loadEquipmentTypes();
};

const handleCreateType = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();

  const name = newTypeName.trim();

  if (!name) {
    setTypeManagerError('Enter an equipment type name.');
    return;
  }

  const duplicate = equipmentTypes.some(
    (item) => item.name.trim().toLowerCase() === name.toLowerCase(),
  );

  if (duplicate) {
    setTypeManagerError('This equipment type already exists.');
    return;
  }

  setCreatingType(true);
  setTypeManagerError(null);
  setTypeManagerSuccess(null);

  try {
    const result = await createEquipmentType({ name });

    setEquipmentTypes((current) =>
      [...current, result.data].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );

    setNewTypeName('');
    setTypeManagerSuccess(result.message);
  } catch (error) {
    console.error('Unable to create equipment type:', error);

    setTypeManagerError(
      error instanceof ApiError && error.status === 409
        ? 'An equipment type with this name already exists.'
        : getErrorMessage(error, 'Unable to create equipment type.'),
    );
  } finally {
    setCreatingType(false);
  }
};

const handleDeleteType = async (equipmentType: EquipmentType) => {
  if (equipmentType.usageCount > 0 || deletingTypeId !== null) return;

  setDeletingTypeId(equipmentType.id);
  setTypeManagerError(null);
  setTypeManagerSuccess(null);

  try {
    const result = await deleteEquipmentType(equipmentType.id);

    setEquipmentTypes((current) =>
      current.filter((item) => item.id !== equipmentType.id),
    );

    setTypeManagerSuccess(result.message);
  } catch (error) {
    console.error('Unable to delete equipment type:', error);

    setTypeManagerError(
      error instanceof ApiError && error.status === 409
        ? 'This equipment type is already being used and cannot be deleted.'
        : getErrorMessage(error, 'Unable to delete equipment type.'),
    );

    // Refresh the catalog in case its usage count changed.
    void loadEquipmentTypes();
  } finally {
    setDeletingTypeId(null);
  }
};

  useEffect(() => {
    let cancelled = false;

    const loadInventory = async () => {
      try {
        const result = await fetchEquipment({
          status: statusFilter === ALL_STATUSES ? undefined : statusFilter,
          type: typeFilter === ALL_TYPES ? undefined : typeFilter,
        });

        if (cancelled) return;
        setInventory(result);
        setLoadError(null);
      } catch (error) {
        if (cancelled) return;
        console.error('Unable to load equipment inventory:', error);
        setInventory({ items: [], summary: [] });
        setLoadError(getInventoryLoadError(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadInventory();

    return () => {
      cancelled = true;
    };
  }, [statusFilter, typeFilter, refreshKey]);

  const totals = useMemo(
  () =>
    inventory.summary.reduce(
      (result, item) => ({
        total: result.total + item.total,
        available: result.available + item.available,
        inUse: result.inUse + item.inUse,
        maintenance: result.maintenance + item.maintenance,
        decommissioned: result.decommissioned + (item.decommissioned ?? 0),
      }),
      {
        total: 0,
        available: 0,
        inUse: 0,
        maintenance: 0,
        decommissioned: 0,
      },
    ),
  [inventory.summary],
);

  const typeOptions = useMemo(
    () => inventory.summary.map((item) => item.type).sort((a, b) => a.localeCompare(b)),
    [inventory.summary],
  );

  const quantityByType = useMemo(() => {
  const result: Record<string, number> = {};

  inventory.summary.forEach((item) => {
    result[item.type.trim().toLowerCase()] = item.total;
  });

  return result;
}, [inventory.summary]);

const getQuantityForType = (type: string) =>
  quantityByType[type.trim().toLowerCase()] ?? 0;


  const filteredItems = useMemo(() => {
  const query = search.trim().toLowerCase();

  return inventory.items.filter((item) => {
    // Show decommissioned equipment only when requested
    // or when the Decommissioned filter is selected.
    const shouldShowItem =
      item.status !== 'DECOMMISSIONED' ||
      showDecommissioned ||
      statusFilter === 'DECOMMISSIONED';

    if (!shouldShowItem) return false;

    if (!query) return true;

    const assignmentText = item.currentAssignment
      ? `${item.currentAssignment.projectName} ${item.currentAssignment.checkedOutByName}`
      : '';

    return `${item.name} ${item.type} ${item.location} ${assignmentText}`
      .toLowerCase()
      .includes(query);
  });
}, [inventory.items, search, showDecommissioned, statusFilter]);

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
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      console.error('Unable to save equipment:', error);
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
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      console.error('Unable to assign equipment:', error);
      setAssignError(getErrorMessage(error, 'Unable to assign equipment.'));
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
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      console.error('Unable to update equipment status:', error);
      setStatusError(getErrorMessage(error, 'Unable to update equipment status.'));
    } finally {
      setStatusSubmitting(false);
    }
  };

  const renderEquipmentCard = (item: Equipment) => (
  <article
    key={item.id}
    className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
  >
    {/* Card heading */}
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <Icon name="box" className="h-5 w-5" />
        </div>

        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-900">
            {item.name}
          </h3>
          <p className="mt-1 truncate text-xs text-slate-400">
            {item.id}
          </p>
        </div>
      </div>

      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${statusClasses(item.status)}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        {statusLabel(item.status)}
      </span>
    </div>

   {/* Equipment details */}
<div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">

  {/* Equipment Type */}
  <div className="min-w-0">
    <p className="text-xs font-medium text-slate-400">
      Equipment Type
    </p>
    <p className="mt-1 break-words text-sm font-medium text-slate-700">
      {item.type}
    </p>
  </div>

  {/* Quantity */}
  <div className="min-w-0">
    <p className="text-xs font-medium text-slate-400">
      Quantity
    </p>
    <p className="mt-1 text-sm font-semibold text-slate-700">
      {item.quantity} units
    </p>
  </div>
    {/* Cost Per Item */}
<div className="min-w-0">
  <p className="text-xs font-medium text-slate-400">
    Cost Per Item
  </p>
  <p className="mt-1 text-sm font-semibold text-slate-700">
    {Number(item.unitCost).toLocaleString('en-MY', {
      style: 'currency',
      currency: 'MYR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}
  </p>
</div>
  {/* Storage Location */}
  <div className="min-w-0">
    <p className="text-xs font-medium text-slate-400">
      Storage Location
    </p>
    <p className="mt-1 flex items-center gap-1.5 break-words text-sm font-medium text-slate-700">
      <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      {item.location}
    </p>
  </div>

{/* Maintenance Notes */}
{item.maintenanceNotes?.trim() && (
  <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50/70 p-3">
    <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">
      Maintenance Notes
    </p>

    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">
      {item.maintenanceNotes}
    </p>
  </div>
)}
</div>

    {/* Assignment details */}
    <div className="my-4 rounded-xl bg-slate-50 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Current Assignment
      </p>

      {item.currentAssignment ? (
        <div className="mt-2">
          <p className="text-sm font-semibold text-slate-800">
            {item.currentAssignment.projectName}
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Assigned to: {item.currentAssignment.checkedOutByName}
          </p>

          <div className="mt-3 border-t border-slate-200 pt-3">
            <p className="text-xs text-slate-400">
              Expected Return
            </p>

            {item.currentAssignment.expectedReturnDate ? (
              <div className="mt-1">
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                  <Icon name="calendar" className="h-4 w-4 text-slate-400" />
                  {formatDate(item.currentAssignment.expectedReturnDate)}
                </span>

                {item.isOverdue && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
                    <Icon name="alert" className="h-3.5 w-3.5" />
                    Overdue return
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-400">
                No expected return date
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <p className="text-sm font-medium text-slate-500">
            Not currently assigned
          </p>
          <p className="mt-1 text-xs text-slate-400">
            No active project assignment.
          </p>
        </div>
      )}
    </div>

    {/* Existing row actions from Change 4 */}
    <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
      <span className="text-xs font-medium text-slate-400">
        Equipment Actions
      </span>

      <EquipmentRowActions
        equipment={item}
        onAssign={() => openAssignDialog(item)}
        onHistory={() => setAssignmentHistoryItem(item)}
        onStatusHistory={() => setStatusHistoryItem(item)}
        onStatus={() => openStatusDialog(item)}
        onEdit={() => openEditDialog(item)}
      />
    </div>
  </article>
);
  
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
      onClick={openTypeManager}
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
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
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

      <section
      aria-label="Equipment inventory summary"
      className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <StatCard label="Total Equipment" value={totals.total} tone="blue" />
     <StatCard label="Available" value={totals.available} tone="green" />
      <StatCard label="In Use" value={totals.inUse} tone="amber" />
      <StatCard label="Maintenance" value={totals.maintenance} tone="purple" />
      <StatCard label="Decommissioned" value={totals.decommissioned} tone="gray" />
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Equipment Inventory</h2>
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
        <span>· {totals.decommissioned} decommissioned in inventory</span>
      </>
    ) : (
      <>
        Showing active equipment
        <span>· {totals.decommissioned} decommissioned hidden</span>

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
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
                  <option key={option.value} value={option.value}>{option.label}</option>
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
                  <option key={type} value={type}>{type}</option>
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
          <div className="m-5 rounded-xl border border-red-200 bg-red-50 p-4" role="alert">
            <p className="text-sm font-semibold text-red-900">Unable to load equipment inventory</p>
            <p className="mt-1 text-sm text-red-800">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRefreshKey((value) => value + 1);
              }}
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 transition hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        )}
        {viewMode === 'cards' ? (
  loading ? (
    <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 text-slate-400">
      <span className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-brand-navy" />
      <p className="text-sm">Loading equipment inventory…</p>
    </div>
  ) : filteredItems.length === 0 ? (
    <div className="flex min-h-[260px] flex-col items-center justify-center px-5 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <Icon name="box" className="h-6 w-6" />
      </div>

      <p className="mt-3 text-sm font-semibold text-slate-700">
        {loadError ? 'Equipment data is unavailable' : 'No equipment found'}
      </p>

      <p className="mt-1 max-w-md text-sm text-slate-500">
        {loadError
          ? 'Check that the US07 equipment endpoints are running in the backend.'
          : hasFilters
            ? 'Try changing your search or filters.'
            : totals.decommissioned > 0
              ? 'All remaining equipment records are decommissioned. Select Show above to view them.'
              : 'Add your first equipment item to start building the inventory.'}
      </p>
    </div>
  ) : (
    <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
      {filteredItems.map(renderEquipmentCard)}
    </div>
  )
) : (
        <div className="overflow-x-auto pb-48 lg:pb-0">
          <table className="w-full min-w-[980px] border-collapse text-left">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
  <tr>
    <th className="px-5 py-4">Equipment</th>
    <th className="px-5 py-4">Type</th>
    <th className="px-5 py-4">Quantity</th>
    <th className="px-5 py-4">Cost Per Item</th>
    <th className="px-5 py-4">Location</th>
    <th className="px-5 py-4">Maintenance Notes</th>
    <th className="px-5 py-4">Current Assignment</th>
    <th className="px-5 py-4">Expected Return</th>
    <th className="px-5 py-4">Status</th>
    <th className="px-5 py-4 text-right">Actions</th>
  </tr>
</thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-14 text-center text-sm text-slate-500">
                    Loading equipment inventory…
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-14 text-center">
                    <div className="mx-auto flex max-w-md flex-col items-center">
                      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                        <Icon name="box" className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">
                        {loadError ? 'Equipment data is unavailable' : 'No equipment found'}
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        {loadError
                          ? 'Check that the US07 equipment endpoints are running in the backend.'
                         : hasFilters
                         ? 'Try changing your search or filters.'
                         : totals.decommissioned > 0
                         ? 'All remaining equipment records are decommissioned. Select Show above to view them.'
                         : 'Add your first equipment item to start building the inventory.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                          <Icon name="box" className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          <p className="mt-0.5 text-xs text-slate-400">{item.id}</p>
                        </div>
                      </div>
          </td>
<td className="px-5 py-4 text-sm text-slate-600">
  {item.type}
</td>
                        <td className="px-5 py-4">
                      <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
                       {item.quantity} units
                     </span>
                    </td>
                    <td className="px-5 py-4 text-sm font-medium text-slate-700">
                    {Number(item.unitCost).toLocaleString('en-MY', {
                    style: 'currency',
                    currency: 'MYR',
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                    })}
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                        <Icon name="pin" className="h-4 w-4 text-slate-400" />
                        {item.location}
                      </span>
                    </td>
                    <td className="max-w-xs px-5 py-4">
  {item.maintenanceNotes?.trim() ? (
    <p className="whitespace-pre-wrap break-words text-sm text-slate-600">
      {item.maintenanceNotes}
    </p>
  ) : (
    <span className="text-sm text-slate-400">—</span>
  )}
</td>
                    <td className="px-5 py-4">
                      {item.currentAssignment ? (
                        <div>
                          <p className="text-sm font-medium text-slate-800">{item.currentAssignment.projectName}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{item.currentAssignment.checkedOutByName}</p>
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400">Not assigned</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      {item.currentAssignment?.expectedReturnDate ? (
                        <div>
                          <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                            <Icon name="calendar" className="h-4 w-4 text-slate-400" />
                            {formatDate(item.currentAssignment.expectedReturnDate)}
                          </span>
                          {item.isOverdue && (
                            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-red-600">
                              <Icon name="alert" className="h-3.5 w-3.5" />
                              Overdue return
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${statusClasses(item.status)}`}>
                        <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
                        {statusLabel(item.status)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <EquipmentRowActions
  equipment={item}
  onAssign={() => openAssignDialog(item)}
  onHistory={() => setAssignmentHistoryItem(item)}
  onStatusHistory={() => setStatusHistoryItem(item)}
  onStatus={() => openStatusDialog(item)}
  onEdit={() => openEditDialog(item)}
/>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>

 {dialogOpen && (
  <EquipmentFormDialog
    equipment={dialogEquipment}
    equipmentTypes={equipmentTypes}
    equipmentTypesLoading={equipmentTypesLoading}
    submitting={submitting}
    error={formError}
    onClose={closeDialog}
    onSave={handleSave}
    onManageTypes={openTypeManager}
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

{typeManagerOpen && (
  <EquipmentTypeManagerDialog
    types={equipmentTypes}
    loading={equipmentTypesLoading}
    creating={creatingType}
    deletingTypeId={deletingTypeId}
    error={typeManagerError}
    successMessage={typeManagerSuccess}
    newTypeName={newTypeName}
    onNewTypeNameChange={setNewTypeName}
    onClose={() => setTypeManagerOpen(false)}
    onCreate={handleCreateType}
    onDelete={handleDeleteType}
  />
)}
</main>
);
}