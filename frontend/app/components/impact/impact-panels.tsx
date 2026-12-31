"use client";

import { useCallback, useState } from "react";
import { Button, Message, Segmented } from "@/components/ui";
import {
  getImpactReviewQueue,
  getProjectImpactEntries,
  getPublicImpact,
} from "@/services/impactService";
import type { ImpactStatus } from "@/types/impact";
import { ImpactEntriesManager } from "./impact-entries-manager";
import { PublicImpactSection } from "./public-impact-section";
import { useImpactRequest } from "./use-impact-request";

export function ProjectImpactPanel({ projectId }: { projectId: string }) {
  const load = useCallback(
    () => getProjectImpactEntries(projectId),
    [projectId],
  );
  const { result, retry } = useImpactRequest(load);
  return (
    <section className="space-y-3" aria-labelledby="project-impact">
      <h2 id="project-impact" className="text-lg font-semibold text-ink">
        Community Impact
      </h2>
      {!result ? (
        <p role="status" className="text-sm text-muted">
          Loading impact entries…
        </p>
      ) : result.error !== undefined ? (
        <Message
          action={
            <Button size="compact" variant="secondary" onClick={retry}>
              Retry
            </Button>
          }
        >
          {result.error}
        </Message>
      ) : (
        <ImpactEntriesManager
          userRole="PROJECT_MANAGER"
          projectId={projectId}
          initialEntries={result.data}
          onReload={retry}
        />
      )}
    </section>
  );
}

function AdminImpactQueue({ status }: { status: ImpactStatus }) {
  const load = useCallback(() => getImpactReviewQueue(status), [status]);
  const { result, retry } = useImpactRequest(load);
  if (!result)
    return (
      <p role="status" className="text-sm text-muted">
        Loading impact queue…
      </p>
    );
  if (result.error !== undefined) {
    return (
      <Message
        action={
          <Button size="compact" variant="secondary" onClick={retry}>
            Retry
          </Button>
        }
      >
        {result.error}
      </Message>
    );
  }
  return (
    <ImpactEntriesManager
      userRole="ADMIN"
      queueStatus={status}
      initialEntries={result.data}
      onReload={retry}
    />
  );
}

export function AdminImpactPanel() {
  const [status, setStatus] = useState<ImpactStatus>("PENDING");
  return (
    <section aria-label="Impact verification" className="space-y-4">
      <Segmented<ImpactStatus>
        label="Verification status"
        value={status}
        onChange={setStatus}
        options={[
          { value: "PENDING", label: "Waiting for verification" },
          { value: "VERIFIED", label: "Verified" },
        ]}
      />
      <AdminImpactQueue key={status} status={status} />
    </section>
  );
}

export function PublicImpactPanel({ listingId }: { listingId: string }) {
  const load = useCallback(() => getPublicImpact(listingId), [listingId]);
  const { result, retry } = useImpactRequest(load);
  if (result?.data)
    return <PublicImpactSection impact={result.data} listingId={listingId} />;
  return (
    <section className="space-y-3" aria-labelledby="community-impact">
      <h2 id="community-impact" className="font-display text-3xl text-ink">
        Community Impact
      </h2>
      {result?.error !== undefined ? (
        <Message
          action={
            <Button size="compact" variant="secondary" onClick={retry}>
              Retry
            </Button>
          }
        >
          Community impact is unavailable right now.
        </Message>
      ) : (
        <p role="status" className="text-sm text-muted">
          Loading community impact…
        </p>
      )}
    </section>
  );
}
