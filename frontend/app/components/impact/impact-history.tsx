"use client";

import { useCallback, useState } from "react";
import { Button, Dialog, Message } from "@/components/ui";
import {
  formatActorRoleLabel,
  formatImpactDate,
  IMPACT_ACTION_LABELS,
} from "@/lib/impact";
import {
  getImpactEntryHistory,
  getPublicImpactHistory,
} from "@/services/impactService";
import { ImpactChanges } from "./impact-changes";
import { useImpactRequest } from "./use-impact-request";

function PublicHistoryRows({ listingId }: { listingId: string }) {
  const load = useCallback(
    () => getPublicImpactHistory(listingId),
    [listingId],
  );
  const { result, retry } = useImpactRequest(load);
  if (!result)
    return (
      <p role="status" className="mt-3 text-sm text-muted">
        Loading change history…
      </p>
    );
  if (result.error !== undefined) {
    return (
      <Message
        className="mt-3"
        action={
          <Button variant="secondary" size="compact" onClick={retry}>
            Retry
          </Button>
        }
      >
        {result.error}
      </Message>
    );
  }
  if (!result.data.length)
    return (
      <p className="mt-3 text-sm text-muted">No public changes recorded yet.</p>
    );
  return (
    <ol className="mt-3 space-y-2">
      {result.data.map((item, index) => (
        <li
          key={`${item.at}-${index}`}
          className="rounded-control border border-edge bg-canvas p-3 text-sm text-body"
        >
          <p className="wrap-break-word">
            <strong>{IMPACT_ACTION_LABELS[item.action]}</strong> ·{" "}
            {item.entryTitle} · {formatActorRoleLabel(item.actorRole)} ·{" "}
            {formatImpactDate(item.at)}
          </p>
          <ImpactChanges changes={item.changes} />
        </li>
      ))}
    </ol>
  );
}

export function PublicImpactHistory({ listingId }: { listingId: string }) {
  const [requested, setRequested] = useState(false);
  return (
    <details
      className="border-t border-edge pt-4"
      onToggle={(event) => {
        if (event.currentTarget.open) setRequested(true);
      }}
    >
      <summary className="w-fit cursor-pointer py-2 text-sm font-semibold text-brand-navy">
        View change history
      </summary>
      {requested && <PublicHistoryRows listingId={listingId} />}
    </details>
  );
}

export function ImpactHistoryDialog({
  id,
  title,
  onClose,
}: {
  id: string;
  title: string;
  onClose: () => void;
}) {
  const load = useCallback(() => getImpactEntryHistory(id), [id]);
  const { result, retry } = useImpactRequest(load);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Impact entry history"
      titleId="impact-history-title"
      description={title}
      size="lg"
    >
      {!result ? (
        <p role="status" className="text-sm text-muted">
          Loading change history…
        </p>
      ) : result.error !== undefined ? (
        <Message
          action={
            <Button variant="secondary" size="compact" onClick={retry}>
              Retry
            </Button>
          }
        >
          {result.error}
        </Message>
      ) : !result.data.length ? (
        <p className="text-sm text-muted">No changes recorded yet.</p>
      ) : (
        <ol className="space-y-2">
          {result.data.map((item) => (
            <li
              key={item.id}
              className="rounded-control border border-edge bg-canvas p-3 text-sm text-body"
            >
              <p className="wrap-break-word">
                <strong>{IMPACT_ACTION_LABELS[item.action]}</strong> ·{" "}
                {item.actorName} ({formatActorRoleLabel(item.actorRole)}) ·{" "}
                {formatImpactDate(item.createdAt)}
              </p>
              <ImpactChanges changes={item.changes} />
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}
