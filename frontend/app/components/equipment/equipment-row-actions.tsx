'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/equipment/equipment-icons';
import type { Equipment } from '@/types/equipment';

export const LOCKED_ACTION_LABEL = "Checked out to another manager's project";

const ICON_BUTTON_CLASS =
  'inline-flex h-10 w-10 min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-slate-200 disabled:hover:bg-white disabled:hover:text-slate-600';

interface EquipmentRowAction {
  key: string;
  ariaLabel: string;
  title: string;
  menuLabel: string;
  icon: IconName;
  disabled?: boolean;
  onClick: () => void;
}

interface EquipmentRowActionsProps {
  equipment: Equipment;
  /** False when the item is checked out to another manager's project. */
  canChange: boolean;
  /** `cluster` shows every action as an icon; `compact` shows one plus a menu. */
  variant: 'cluster' | 'compact';
  onAssign: () => void;
  onHistory: () => void;
  onStatusHistory: () => void;
  onStatus: () => void;
  onEdit: () => void;
}

export default function EquipmentRowActions({
  equipment,
  canChange,
  variant,
  onAssign,
  onHistory,
  onStatusHistory,
  onStatus,
  onEdit,
}: EquipmentRowActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const statusAction =
    equipment.status === 'DECOMMISSIONED'
      ? { label: 'Restore Equipment', icon: 'restore' as const }
      : equipment.status === 'IN_USE'
        ? { label: 'Return Equipment', icon: 'return' as const }
        : equipment.status === 'AVAILABLE'
          ? { label: 'Mark Maintenance', icon: 'maintenance' as const }
          : { label: 'Set Available', icon: 'available' as const };

  const describe = (label: string) => (canChange ? label : LOCKED_ACTION_LABEL);

  const assignAction: EquipmentRowAction | null =
    equipment.status === 'AVAILABLE'
      ? {
          key: 'assign',
          ariaLabel: `Assign ${equipment.name}`,
          title: `Assign ${equipment.name}`,
          menuLabel: 'Assign',
          icon: 'assign',
          onClick: onAssign,
        }
      : null;

  const historyAction: EquipmentRowAction = {
    key: 'history',
    ariaLabel: `View assignment history for ${equipment.name}`,
    title: `View assignment history for ${equipment.name}`,
    menuLabel: 'Assignment History',
    icon: 'history',
    onClick: onHistory,
  };

  const statusHistoryAction: EquipmentRowAction = {
    key: 'status-history',
    ariaLabel: `View status history for ${equipment.name}`,
    title: `View status history for ${equipment.name}`,
    menuLabel: 'Status History',
    icon: 'activity',
    onClick: onStatusHistory,
  };

  const changeStatusAction: EquipmentRowAction = {
    key: 'status',
    ariaLabel: describe(`${statusAction.label} for ${equipment.name}`),
    title: describe(`${statusAction.label} for ${equipment.name}`),
    menuLabel: statusAction.label,
    icon: statusAction.icon,
    disabled: !canChange,
    onClick: onStatus,
  };

  const editAction: EquipmentRowAction = {
    key: 'edit',
    ariaLabel: describe(`Edit ${equipment.name}`),
    title: describe(`Edit ${equipment.name}`),
    menuLabel: 'Edit',
    icon: 'edit',
    disabled: !canChange,
    onClick: onEdit,
  };

  const allActions = [
    ...(assignAction ? [assignAction] : []),
    historyAction,
    statusHistoryAction,
    changeStatusAction,
    editAction,
  ];

  // Compact rows: one primary action, everything else in the overflow menu.
  const primaryAction = assignAction ?? changeStatusAction;
  const menuActions =
    variant === 'compact'
      ? allActions.filter((action) => action.key !== primaryAction.key)
      : allActions;

  const renderIconButton = (action: EquipmentRowAction) => (
    <button
      key={action.key}
      type="button"
      title={action.title}
      aria-label={action.ariaLabel}
      disabled={action.disabled}
      onClick={action.onClick}
      className={ICON_BUTTON_CLASS}
    >
      <Icon name={action.icon} className="h-4 w-4" />
    </button>
  );

  const menu = (
    <div
      ref={containerRef}
      className={variant === 'cluster' ? 'relative lg:hidden' : 'relative'}
    >
      <button
        ref={triggerRef}
        type="button"
        title={`More actions for ${equipment.name}`}
        aria-label={`More actions for ${equipment.name}`}
        aria-haspopup="true"
        aria-expanded={menuOpen}
        aria-controls={`equipment-actions-${equipment.id}`}
        onClick={() => setMenuOpen((current) => !current)}
        className={ICON_BUTTON_CLASS}
      >
        <Icon name="more" className="h-5 w-5" />
      </button>

      {menuOpen && (
        <div
          id={`equipment-actions-${equipment.id}`}
          role="group"
          aria-label={`Actions for ${equipment.name}`}
          className="absolute right-0 top-full z-30 mt-2 min-w-56 rounded-xl border border-slate-200 bg-white p-2 text-left shadow-xl"
        >
          {menuActions.map((action) => (
            <button
              key={action.key}
              type="button"
              title={action.title}
              aria-label={action.ariaLabel}
              disabled={action.disabled}
              onClick={() => {
                // Focus the trigger first so a dialog opened by the action
                // restores focus here rather than to <body>.
                triggerRef.current?.focus();
                setMenuOpen(false);
                action.onClick();
              }}
              className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-slate-700"
            >
              <Icon name={action.icon} className="h-4 w-4 shrink-0" />
              <span>{action.menuLabel}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (variant === 'compact') {
    return (
      <div className="flex items-center justify-end gap-1.5">
        {renderIconButton(primaryAction)}
        {menu}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end">
      <div className="hidden items-center justify-end gap-1.5 lg:flex">
        {allActions.map(renderIconButton)}
      </div>
      {menu}
    </div>
  );
}
