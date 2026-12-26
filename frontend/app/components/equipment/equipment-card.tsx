import { Calendar, MapPin, Package } from 'lucide-react';
import EquipmentRowActions from '@/components/equipment/equipment-row-actions';
import type { EquipmentRowHandlers } from '@/components/equipment/equipment-table';
import { Badge, tileClasses } from '@/components/ui';
import {
  canChangeEquipment,
  formatMyr,
  formatUnits,
  statusLabel,
} from '@/lib/equipment';
import { formatDate } from '@/lib/format';
import { EQUIPMENT_STATUS_TONE, TONE_BOX } from '@/lib/tones';
import type { Equipment } from '@/types/equipment';

interface EquipmentCardProps extends EquipmentRowHandlers {
  item: Equipment;
  userId: string | null;
}

const DETAIL_LABEL = 'text-xs font-medium text-muted';
const OVERLINE = 'text-xs font-semibold uppercase tracking-caps';

export default function EquipmentCard({
  item,
  userId,
  ...handlers
}: EquipmentCardProps) {
  const assignment = item.currentAssignment;

  return (
    // Several actions and no single destination: a static tile, no hover.
    <article className={tileClasses({ className: 'flex min-w-0 flex-col' })}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-navy/10 text-brand-navy">
            <Package aria-hidden="true" className="size-5" />
          </div>
          <h3 className="min-w-0 break-words text-base font-semibold text-ink">
            {item.name}
          </h3>
        </div>

        <Badge tone={EQUIPMENT_STATUS_TONE[item.status]} className="shrink-0">
          {statusLabel(item.status)}
        </Badge>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-divider pt-4">
        <div className="min-w-0">
          <p className={DETAIL_LABEL}>Equipment Type</p>
          <p className="mt-1 break-words text-sm font-medium text-ink">
            {item.type}
          </p>
        </div>

        <div className="min-w-0">
          <p className={DETAIL_LABEL}>Quantity</p>
          <p className="mt-1 font-mono text-sm font-medium tabular-nums text-ink">
            {formatUnits(item.quantity)}
          </p>
        </div>

        <div className="min-w-0">
          <p className={DETAIL_LABEL}>Cost Per Item</p>
          <p className="mt-1 font-mono text-sm font-medium tabular-nums text-ink">
            {formatMyr(item.unitCost)}
          </p>
        </div>

        <div className="min-w-0">
          <p className={DETAIL_LABEL}>Storage Location</p>
          <p className="mt-1 flex items-center gap-1.5 break-words text-sm font-medium text-ink">
            <MapPin aria-hidden="true" className="size-4 shrink-0 text-muted" />
            {item.location}
          </p>
        </div>

        {item.maintenanceNotes?.trim() && (
          <div
            className={`col-span-2 rounded-tile border p-3 ${TONE_BOX[EQUIPMENT_STATUS_TONE.MAINTENANCE]}`}
          >
            <p className={OVERLINE}>Maintenance Notes</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-body">
              {item.maintenanceNotes}
            </p>
          </div>
        )}
      </div>

      <div className="my-4 border-t border-divider pt-4">
        <p className={`${OVERLINE} text-muted`}>Current Assignment</p>

        {assignment ? (
          <div className="mt-2">
            <p className="text-sm font-semibold text-ink">
              {assignment.projectName}
            </p>
            <p className="mt-1 text-xs text-muted">
              Checked out by: {assignment.checkedOutByName}
            </p>

            <div className="mt-3">
              <p className={DETAIL_LABEL}>Expected Return</p>

              {assignment.expectedReturnDate ? (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-sm text-ink">
                    <Calendar aria-hidden="true" className="size-4 text-muted" />
                    {formatDate(assignment.expectedReturnDate)}
                  </span>

                  {item.isOverdue && (
                    <Badge tone="danger">Overdue Return</Badge>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-sm text-muted">
                  No expected return date
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-sm font-medium text-body">
              Not currently assigned
            </p>
            <p className="mt-1 text-xs text-muted">
              No active project assignment.
            </p>
          </div>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-divider pt-4">
        <span className="text-xs font-medium text-muted">Actions</span>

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
