'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Activity,
  CircleCheck,
  History,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Undo2,
  UserPlus,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { IconButton } from '@/components/ui';
import type { Equipment } from '@/types/equipment';

export const LOCKED_ACTION_LABEL = "Checked out to another manager's project";

/** Rough menu height used to decide whether the menu opens below or above its trigger. */
const MENU_HEIGHT_ESTIMATE = 240;
const MENU_GAP = 8;

/**
 * The menu is `position: fixed` next to its trigger, so a table that scrolls
 * inside its panel never clips it (and never has to overflow the panel).
 */
function menuPosition(trigger: HTMLElement): CSSProperties {
  const rect = trigger.getBoundingClientRect();
  const right = Math.max(MENU_GAP, window.innerWidth - rect.right);
  const fitsBelow =
    rect.bottom + MENU_GAP + MENU_HEIGHT_ESTIMATE <= window.innerHeight;
  return fitsBelow
    ? { top: rect.bottom + MENU_GAP, right }
    : { bottom: window.innerHeight - rect.top + MENU_GAP, right };
}

interface EquipmentRowAction {
  key: string;
  ariaLabel: string;
  title: string;
  menuLabel: string;
  icon: LucideIcon;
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
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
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

    // A fixed menu would drift away from its trigger: close it instead.
    const handleViewportChange = () => setMenuOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [menuOpen]);

  const statusAction =
    equipment.status === 'DECOMMISSIONED'
      ? { label: 'Restore Equipment', icon: RotateCcw }
      : equipment.status === 'IN_USE'
        ? { label: 'Return Equipment', icon: Undo2 }
        : equipment.status === 'AVAILABLE'
          ? { label: 'Mark Maintenance', icon: Wrench }
          : { label: 'Set Available', icon: CircleCheck };

  const describe = (label: string) => (canChange ? label : LOCKED_ACTION_LABEL);

  const assignAction: EquipmentRowAction | null =
    equipment.status === 'AVAILABLE'
      ? {
          key: 'assign',
          ariaLabel: `Assign ${equipment.name}`,
          title: `Assign ${equipment.name}`,
          menuLabel: 'Assign',
          icon: UserPlus,
          onClick: onAssign,
        }
      : null;

  const historyAction: EquipmentRowAction = {
    key: 'history',
    ariaLabel: `View assignment history for ${equipment.name}`,
    title: `View assignment history for ${equipment.name}`,
    menuLabel: 'Assignment History',
    icon: History,
    onClick: onHistory,
  };

  const statusHistoryAction: EquipmentRowAction = {
    key: 'status-history',
    ariaLabel: `View status history for ${equipment.name}`,
    title: `View status history for ${equipment.name}`,
    menuLabel: 'Status History',
    icon: Activity,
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
    icon: Pencil,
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
    <IconButton
      key={action.key}
      variant="outline"
      label={action.ariaLabel}
      title={action.title}
      disabled={action.disabled}
      onClick={action.onClick}
    >
      <action.icon aria-hidden="true" />
    </IconButton>
  );

  const menu = (
    <div
      ref={containerRef}
      className={variant === 'cluster' ? 'relative lg:hidden' : 'relative'}
    >
      <IconButton
        ref={triggerRef}
        variant="outline"
        label={`More actions for ${equipment.name}`}
        aria-haspopup="true"
        aria-expanded={menuOpen}
        aria-controls={`equipment-actions-${equipment.id}`}
        onClick={() => {
          if (!menuOpen && triggerRef.current) {
            setMenuStyle(menuPosition(triggerRef.current));
          }
          setMenuOpen((current) => !current);
        }}
      >
        <MoreHorizontal aria-hidden="true" />
      </IconButton>

      {menuOpen && (
        <div
          id={`equipment-actions-${equipment.id}`}
          role="group"
          aria-label={`Actions for ${equipment.name}`}
          style={menuStyle}
          className="fixed z-20 min-w-56 rounded-tile border border-edge bg-surface p-2 text-left shadow-card"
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
              className="flex min-h-10 w-full items-center gap-3 rounded-control px-4 py-2 text-left text-sm font-medium text-body transition-colors hover:bg-canvas hover:text-brand-navy disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-body"
            >
              <action.icon aria-hidden="true" className="size-4 shrink-0" />
              <span>{action.menuLabel}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (variant === 'compact') {
    return (
      <div className="flex items-center justify-end gap-1">
        {renderIconButton(primaryAction)}
        {menu}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end">
      <div className="hidden items-center justify-end gap-1 lg:flex">
        {allActions.map(renderIconButton)}
      </div>
      {menu}
    </div>
  );
}
