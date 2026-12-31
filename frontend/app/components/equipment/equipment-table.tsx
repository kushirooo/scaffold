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

/**
 * Six columns so the table fits a 1280px page inside its panel: type and
 * location sit under the name, the return date under the assignment and the
 * maintenance notes under the status. Narrower screens scroll inside the
 * panel (`tableClasses.bleed`); the row menu is fixed-positioned, so it is
 * never clipped by that scroll container.
 */
export default function EquipmentTable({
  items,
  userId,
  ...handlers
}: EquipmentTableProps) {
  return (
    <div className={tableClasses.bleed}>
      <table className={cx(tableClasses.table, 'min-w-[880px]')}>
        <thead>
          <tr className={tableClasses.headRow}>
            <th scope="col" className={tableClasses.th}>
              Equipment
            </th>
            <th scope="col" className={cx(tableClasses.th, 'text-right')}>
              Quantity
            </th>
            <th scope="col" className={cx(tableClasses.th, 'text-right')}>
              Unit Cost
            </th>
            <th scope="col" className={tableClasses.th}>
              Assignment
            </th>
            <th scope="col" className={tableClasses.th}>
              Status
            </th>
            <th scope="col" className={cx(tableClasses.th, 'text-right')}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const assignment = item.currentAssignment;
            const notes = item.maintenanceNotes?.trim();
            return (
              <tr key={item.id} className={tableClasses.row}>
                <td className={cx(tableClasses.td, 'min-w-56')}>
                  <p className="break-words font-semibold text-ink">
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {item.type}
                    <span aria-hidden="true"> · </span>
                    {item.location}
                  </p>
                </td>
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
                <td className={cx(tableClasses.td, 'min-w-52')}>
                  {assignment ? (
                    <div>
                      <p className="font-medium text-ink">
                        {assignment.projectName}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {assignment.checkedOutByName}
                        {assignment.expectedReturnDate ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            Return{' '}
                            <span className="whitespace-nowrap font-mono">
                              {formatDate(assignment.expectedReturnDate)}
                            </span>
                          </>
                        ) : null}
                      </p>
                      {item.isOverdue && (
                        <Badge tone="danger" className="mt-1">
                          Overdue Return
                        </Badge>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted">Not assigned</span>
                  )}
                </td>
                <td className={cx(tableClasses.td, 'max-w-56')}>
                  <Badge tone={EQUIPMENT_STATUS_TONE[item.status]}>
                    {statusLabel(item.status)}
                  </Badge>
                  {notes ? (
                    <p
                      className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted"
                      title={notes}
                    >
                      <span className="sr-only">Maintenance notes: </span>
                      {notes}
                    </p>
                  ) : null}
                </td>
                <td className={cx(tableClasses.td, 'text-right')}>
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
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
