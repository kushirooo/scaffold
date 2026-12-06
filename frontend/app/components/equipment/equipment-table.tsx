import { Icon } from '@/components/equipment/equipment-icons';
import EquipmentRowActions from '@/components/equipment/equipment-row-actions';
import {
  canChangeEquipment,
  formatDate,
  formatMyr,
  formatUnits,
  statusClasses,
  statusLabel,
} from '@/lib/equipment';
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

const HEADER_CELL = 'px-3 py-4';

export default function EquipmentTable({
  items,
  userId,
  ...handlers
}: EquipmentTableProps) {
  return (
    // Horizontal scrolling is only a fallback below lg; from lg up the table
    // fits its container, so the row overflow menu is never clipped.
    <div className="overflow-x-auto pb-48 lg:overflow-visible lg:pb-0">
      <table className="w-full min-w-[980px] border-collapse text-left lg:min-w-0">
        <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className={`${HEADER_CELL} pl-5`}>Equipment</th>
            <th className={HEADER_CELL}>Type</th>
            <th className={HEADER_CELL}>Quantity</th>
            <th className={HEADER_CELL}>Cost Per Item</th>
            <th className={HEADER_CELL}>Location</th>
            <th className={HEADER_CELL}>Maintenance Notes</th>
            <th className={HEADER_CELL}>Current Assignment</th>
            <th className={HEADER_CELL}>Expected Return</th>
            <th className={HEADER_CELL}>Status</th>
            <th className={`${HEADER_CELL} pr-5 text-right`}>Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => (
            <tr
              key={item.id}
              className="align-top transition hover:bg-slate-50/70"
            >
              <td className="min-w-40 py-4 pl-5 pr-3">
                <div className="flex items-center gap-3">
                  <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 xl:flex">
                    <Icon name="box" className="h-5 w-5" />
                  </div>
                  <p className="min-w-0 break-words text-sm font-semibold text-slate-900">
                    {item.name}
                  </p>
                </div>
              </td>
              <td className="px-3 py-4 text-sm text-slate-600">{item.type}</td>
              <td className="px-3 py-4">
                <span className="inline-flex whitespace-nowrap rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
                  {formatUnits(item.quantity)}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-4 text-sm font-medium text-slate-700">
                {formatMyr(item.unitCost)}
              </td>
              <td className="px-3 py-4 text-sm text-slate-600">
                {item.location}
              </td>
              <td className="max-w-48 px-3 py-4">
                {item.maintenanceNotes?.trim() ? (
                  <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-slate-600">
                    {item.maintenanceNotes}
                  </p>
                ) : (
                  <span className="text-sm text-slate-400">—</span>
                )}
              </td>
              <td className="px-3 py-4">
                {item.currentAssignment ? (
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      {item.currentAssignment.projectName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.currentAssignment.checkedOutByName}
                    </p>
                  </div>
                ) : (
                  <span className="text-sm text-slate-400">Not assigned</span>
                )}
              </td>
              <td className="px-3 py-4">
                {item.currentAssignment?.expectedReturnDate ? (
                  <div>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-slate-600">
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
              <td className="px-3 py-4">
                <span
                  className={`inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${statusClasses(item.status)}`}
                >
                  <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
                  {statusLabel(item.status)}
                </span>
              </td>
              <td className="py-4 pl-3 pr-5 text-right">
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
