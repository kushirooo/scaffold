/** Contract 17.1 and 17.2 texts of the US21 routes. */
export const EMAIL_MESSAGES = {
  settingsSaved: 'Email settings saved.',
  unsubscribeAll: 'You will no longer get emails from MARS.',
  unsubscribeTopic: (label: string): string =>
    `You will no longer get ${label} emails.`,
  announcementQueued: (count: number): string =>
    count === 1
      ? 'Announcement queued for 1 person.'
      : `Announcement queued for ${count} people.`,
  deliveryQueued: 'Email queued again.',
  topicNotAvailable: 'This email type is not available for your role.',
  invalidUnsubscribeLink: 'This unsubscribe link is not valid.',
  invalidRole: 'Select valid roles.',
  noRecipients: 'No active users with these roles get announcement emails.',
  deliveryNotFailed: 'Only a failed email can be sent again.',
  announcementLimit: 'You can send up to 5 announcements a day.',
  emptySettings: 'Change at least one email setting.',
  settingNotBoolean: 'Turn each email setting on or off.',
  allNotBoolean: 'Send all as true or false.',
  subject: 'Enter a subject of 1 to 150 characters.',
  body: 'Enter a message of 1 to 5,000 characters.',
  invalidStatus: 'Select a valid status.',
} as const;

export const MAX_ANNOUNCEMENT_SUBJECT = 150;
export const MAX_ANNOUNCEMENT_BODY = 5000;
export const MAX_ANNOUNCEMENTS_PER_DAY = 5;
export const ANNOUNCEMENT_HISTORY_LIMIT = 50;
export const DELIVERY_LIST_LIMIT = 200;
export const DELIVERY_STATUSES = ['FAILED', 'QUEUED', 'SENT'] as const;
export type DeliveryStatusFilter = (typeof DELIVERY_STATUSES)[number];
