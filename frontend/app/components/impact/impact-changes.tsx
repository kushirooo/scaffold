import { formatImpactChangeValue } from "@/lib/impact";
import type { ImpactFieldChange } from "@/types/impact";

const fieldLabels: Record<string, string> = {
  occurredOn: "Date",
  title: "Title",
  description: "Description",
  beneficiaries: "Beneficiaries",
  hoursWorked: "Hours worked",
  fundsRaised: "Funds raised",
  status: "Status",
  reason: "Reason",
  file: "Report file",
};

export function ImpactChanges({ changes }: { changes: ImpactFieldChange[] }) {
  if (!changes.length) return null;
  return (
    <dl className="mt-2 space-y-1 text-sm wrap-break-word">
      {changes.map(({ field, from, to }) => (
        <div key={field}>
          <dt className="inline font-semibold">
            {fieldLabels[field] ?? field}:{" "}
          </dt>
          <dd className="inline">
            {field === "reason" ? (
              formatImpactChangeValue(field, to)
            ) : (
              <>
                {formatImpactChangeValue(field, from)} →{" "}
                {formatImpactChangeValue(field, to)}
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
