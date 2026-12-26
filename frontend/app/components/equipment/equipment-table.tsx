import { Package } from 'lucide-react';
import EquipmentRowActions from '@/components/equipment/equipment-row-actions';
import { Badge, tableClasses } from '@/components/ui';
import { cx } from '@/lib/cx';
import {
  canChangeEquipment,
  formatMyr,
  formatUnits,
  statusLabel,
} from '@/lib/equipment';
import { formatDate } from '@/lib/format';
import { EQUIPMENT_STATUS_TONE } from '@/lib/tones';
import type { Equipment } from '@/types/equipment';

export interface EquipmentRowHandlers {
  onAssign: (item: Equipment) => void;
  onHistory: (item: Equipment) => void;
  onStatusHistory: (item: Equipment) => void;
  onStatus: (item: Equipment) => void;
  onEdit: (item: Equipment) => void;
}

interface EquipmentTableProps extends EquipmentRowHandlers {
  items: Equipment[];
  userId: string | null;
}

export default function EquipmentTable({
  items,
  userId,
  ...handlers
}: EquipmentTableProps) {
  return (
    // Horizontal scrolling is only a fallback below lg; from lg up the table
    // fits its container, so the row overflow menu is never clipped.
    <div className="-mx-6 overflow-x-auto pb-48 lg:overflow-visible lg:pb-0">
      <table className={cx(tableClasses.table, 'min-w-[980px] lg:min-w-0')}>
        <thead>
          <tr className={tableClasses.headRow}>
            <th scope="col" className={cx(tableClasses.th, 'pl-6')}>
              Equipment
            </th>
            <th scope="col" className={tableClasses.th}>
              Type
            </th>
            <th scope="col" className={cx(tableClasses.th, 'text-right')}>
              Quantity
            </th>
            <th scope="col" className={cx(tableClasses.th, 'text-right')}>
              Cost Per Item
            </th>
            <th scope="col" className={tableClasses.th}>
              Location
            </th>
            <th scope="col" className={tableClasses.th}>
              Maintenance Notes
            </th>
            <th scope="col" className={tableClasses.th}>
              Current Assignment
            </th>
            <th scope="col" className={tableClasses.th}>
              Expected Return
            </th>
            <th scope="col" className={tableClasses.th}>
              Status
            </th>
            <th scope="col" className={cx(tableClasses.th, 'pr-6 text-right')}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className={tableClasses.row}>
              <td className={cx(tableClasses.td, 'min-w-40 pl-6')}>
                <div className="flex items-center gap-3">
                  <div className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-brand-navy/10 text-brand-navy xl:flex">
                    <Package aria-hidden="true" className="size-[18px]" />
                  </div>
                  <p className="min-w-0 break-words font-semibold text-ink">
                    {item.name}
                  </p>
                </div>
              </td>
              <td className={tableClasses.td}>{item.type}</td>
              <td
                className={cx(
                  tableClasses.td,
                  tableClasses.numeric,
                  'whitespace-nowrap',
                )}
              >
                {formatUnits(item.quantity)}
              </td>
              <td
                className={cx(
                  tableClasses.td,
                  tableClasses.numeric,
                  'whitespace-nowrap text-ink',
                )}
              >
                {formatMyr(item.unitCost)}
              </td>
              <td className={tableClasses.td}>{item.location}</td>
              <td className={cx(tableClasses.td, 'max-w-48')}>
                {item.maintenanceNotes?.trim() ? (
                  <p className="line-clamp-3 whitespace-pre-wrap break-words">
                    {item.maintenanceNotes}
                  </p>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className={tableClasses.td}>
                {item.currentAssignment ? (
                  <div>
                    <p className="font-medium text-ink">
                      {item.currentAssignment.projectName}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {item.currentAssignment.checkedOutByName}
                    </p>
                  </div>
                ) : (
                  <span className="text-muted">Not assigned</span>
                )}
              </td>
              <td className={tableClasses.td}>
                {item.currentAssignment?.expectedReturnDate ? (
                  <div className="flex flex-col items-start gap-1">
                    <span className="whitespace-nowrap font-mono">
                      {formatDate(item.currentAssignment.expectedReturnDate)}
                    </span>
                    {item.isOverdue && (
                      <Badge tone="danger">Overdue Return</Badge>
                    )}
                  </div>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className={tableClasses.td}>
                <Badge tone={EQUIPMENT_STATUS_TONE[item.status]}>
                  {statusLabel(item.status)}
                </Badge>
              </td>
              <td className={cx(tableClasses.td, 'pr-6 text-right')}>
                <EquipmentRowActions
                  equipment={item}
                  canChange={canChangeEquipment(item, userId)}
                  variant="compact"
                  onAssign={() => handlers.onAssign(item)}
                  onHistory={() => handlers.onHistory(item)}
                  onStatusHistory={() => handlers.onStatusHistory(item)}
                  onStatus={() => handlers.onStatus(item)}
                  onEdit={() => handlers.onEdit(item)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
