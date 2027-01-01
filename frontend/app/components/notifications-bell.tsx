'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, BellOff } from 'lucide-react';
import { ApiError } from '@/lib/api';
import {
  createNotificationReadController,
  getNotificationHref,
  handleNotificationLinkClick,
} from '@/lib/notifications';
import {
  fetchProjectNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/projectService';
import type { ProjectNotification } from '@/types/project';
import { formatDateTime } from '@/lib/format';
import { cx } from '@/lib/cx';
import { TONE_DOT } from '@/lib/tones';
import { Button, EmptyState, IconButton, Message, SkeletonRows } from '@/components/ui';

export default function NotificationsBell() {
  const popupId = useId();
  const [items, setItems] = useState<ProjectNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingIds, setMarkingIds] = useState<Set<string>>(() => new Set());
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const readController = useMemo(
    () =>
      createNotificationReadController(markNotificationRead, {
        onPendingChange: (id, pending) => {
          setMarkingIds((current) => {
            const next = new Set(current);
            if (pending) next.add(id);
            else next.delete(id);
            return next;
          });
        },
        onSuccess: (updated) => {
          setItems((current) =>
            current.map((item) => (item.id === updated.id ? updated : item)),
          );
        },
        onError: (failure) => {
          setError(
            failure instanceof ApiError ? failure.message : 'Unable to mark the notification.',
          );
        },
      }),
    [],
  );

  const load = useCallback(async () => {
    try {
      setItems(await fetchProjectNotifications());
      setError(null);
    } catch (failure) {
      setError(
        failure instanceof ApiError ? failure.message : 'Unable to load notifications.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchProjectNotifications()
      .then((data) => {
        if (!active) return;
        setItems(data);
        setError(null);
      })
      .catch((failure) => {
        if (!active) return;
        setError(
          failure instanceof ApiError ? failure.message : 'Unable to load notifications.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const unreadCount = items.filter((item) => item.readAt === null).length;

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void load();
  };

  const handleMarkRead = (id: string) => {
    if (markingAll) return;
    setError(null);
    void readController.mark(id);
  };

  const handleMarkAll = async () => {
    if (markingAll || markingIds.size > 0) return;
    setMarkingAll(true);
    setError(null);
    try {
      await markAllNotificationsRead();
      await load();
    } catch (failure) {
      setError(
        failure instanceof ApiError ? failure.message : 'Unable to mark all notifications.',
      );
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <IconButton
        onClick={handleToggle}
        label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={popupId}
        className="relative"
      >
        <Bell aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className={cx(
              'absolute top-1 right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-badge px-1 font-mono text-xs font-semibold text-white',
              TONE_DOT.danger,
            )}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </IconButton>

      {open && (
        <div
          id={popupId}
          role="dialog"
          aria-label="Notifications"
          className="fixed top-16 right-4 z-20 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-tile border border-edge bg-surface shadow-card xl:absolute xl:top-full xl:right-0 xl:mt-2"
        >
          <div className="flex min-h-14 items-center justify-between gap-2 border-b border-divider px-4 py-2">
            <h2 className="text-base font-semibold text-ink">Notifications</h2>
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="compact"
                onClick={() => void handleMarkAll()}
                disabled={markingAll || markingIds.size > 0}
                loading={markingAll}
              >
                {markingAll ? 'Marking…' : 'Mark All Read'}
              </Button>
            )}
          </div>

          {error && (
            <Message tone="error" className="m-3">
              {error}
            </Message>
          )}

          <div className="max-h-[min(24rem,55dvh)] overflow-y-auto">
            {loading ? (
              <SkeletonRows label="Loading notifications…" rows={3} className="p-4" />
            ) : items.length === 0 ? (
              <EmptyState
                className="m-4"
                icon={<BellOff aria-hidden="true" />}
                title="No Notifications Yet"
                description="Project updates will appear here."
              />
            ) : (
              <ul className="divide-y divide-divider">
                {items.map((notification) => {
                  const unread = notification.readAt === null;
                  const href = getNotificationHref(notification.type, notification.projectId, notification.link);
                  const message = (
                    <>
                      <p className="text-sm font-semibold text-ink">{notification.title}</p>
                      <p className="mt-1 text-sm text-body">{notification.message}</p>
                    </>
                  );
                  return (
                    <li
                      key={notification.id}
                      className={cx('px-4 py-3 wrap-anywhere', unread ? 'bg-canvas' : 'bg-surface')}
                    >
                      <div className="flex items-start justify-between gap-2">
                        {href ? (
                          <Link
                            href={href}
                            onClick={() =>
                              handleNotificationLinkClick(
                                notification,
                                () => setOpen(false),
                                handleMarkRead,
                              )
                            }
                            className="min-w-0 hover:underline"
                          >
                            {message}
                          </Link>
                        ) : (
                          <div className="min-w-0">{message}</div>
                        )}
                        {unread && (
                          <span
                            role="img"
                            aria-label="Unread"
                            className={cx('mt-1.5 size-2 shrink-0 rounded-full', TONE_DOT.info)}
                          />
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <time className="font-mono text-xs text-muted" dateTime={notification.createdAt}>
                          {formatDateTime(notification.createdAt)}
                        </time>
                        {unread && (
                          <Button
                            variant="ghost"
                            size="compact"
                            className="-mr-2"
                            onClick={() => void handleMarkRead(notification.id)}
                            disabled={markingAll || markingIds.has(notification.id)}
                            loading={markingIds.has(notification.id)}
                          >
                            {markingIds.has(notification.id) ? 'Marking…' : 'Mark Read'}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <Link
            href="/settings/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-edge px-4 py-3 text-center text-sm font-semibold text-brand-navy hover:bg-canvas"
          >
            Notification settings
          </Link>
        </div>
      )}
    </div>
  );
}
