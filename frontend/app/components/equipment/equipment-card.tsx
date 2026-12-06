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
import type { EquipmentRowHandlers } from '@/components/equipment/equipment-table';
import type { Equipment } from '@/types/equipment';

interface EquipmentCardProps extends EquipmentRowHandlers {
  item: Equipment;
  userId: string | null;
}

export default function EquipmentCard({
  item,
  userId,
  ...handlers
}: EquipmentCardProps) {
  const assignment = item.currentAssignment;

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Icon name="box" className="h-5 w-5" />
          </div>
          <h3 className="min-w-0 break-words text-sm font-semibold text-slate-900">
            {item.name}
          </h3>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${statusClasses(item.status)}`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {statusLabel(item.status)}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">Equipment Type</p>
          <p className="mt-1 break-words text-sm font-medium text-slate-700">
            {item.type}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">Quantity</p>
          <p className="mt-1 text-sm font-semibold text-slate-700">
            {formatUnits(item.quantity)}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">Cost Per Item</p>
          <p className="mt-1 text-sm font-semibold text-slate-700">
            {formatMyr(item.unitCost)}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">Storage Location</p>
          <p className="mt-1 flex items-center gap-1.5 break-words text-sm font-medium text-slate-700">
            <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {item.location}
          </p>
        </div>

        {item.maintenanceNotes?.trim() && (
          <div className="col-span-2 rounded-xl border border-violet-100 bg-violet-50/70 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">
              Maintenance Notes
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">
              {item.maintenanceNotes}
            </p>
          </div>
        )}
      </div>

      <div className="my-4 rounded-xl bg-slate-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Current Assignment
        </p>

        {assignment ? (
          <div className="mt-2">
            <p className="text-sm font-semibold text-slate-800">
              {assignment.projectName}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Checked out by: {assignment.checkedOutByName}
            </p>

            <div className="mt-3 border-t border-slate-200 pt-3">
              <p className="text-xs text-slate-400">Expected Return</p>

              {assignment.expectedReturnDate ? (
                <div className="mt-1">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                    <Icon name="calendar" className="h-4 w-4 text-slate-400" />
                    {formatDate(assignment.expectedReturnDate)}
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

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <span className="text-xs font-medium text-slate-400">
          Equipment Actions
        </span>

        <EquipmentRowActions
          equipment={item}
          canChange={canChangeEquipment(item, userId)}
          variant="cluster"
          onAssign={() => handlers.onAssign(item)}
          onHistory={() => handlers.onHistory(item)}
          onStatusHistory={() => handlers.onStatusHistory(item)}
          onStatus={() => handlers.onStatus(item)}
          onEdit={() => handlers.onEdit(item)}
        />
      </div>
    </article>
  );
}
