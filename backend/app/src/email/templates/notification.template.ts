import type { NotificationType } from '../../generated/prisma/client.js';
import {
  LINK_STYLE,
  type RenderedEmail,
  escapeHtml,
  headerSafe,
  renderButton,
  renderDetail,
  renderHeading,
  renderHtmlParagraph,
  renderLayout,
  renderParagraph,
  renderTextFooter,
} from './render.js';

/** The project name in a subject is cut to this many characters (17.4). */
export const SUBJECT_PROJECT_LIMIT = 80;

export const BUTTON_LABEL = 'Open in MARS';
export const ANNOUNCEMENT_SIGN_OFF = 'Sent by the RAF CONSULT admin team.';

/** "Action required" text of each notification type (contract 17.4). */
export const ACTION_REQUIRED: Readonly<Record<NotificationType, string>> = {
  TASK_ASSIGNED: 'Open the task and plan it before the due date.',
  MILESTONE_UPDATE: 'Check the milestone and its remaining tasks.',
  DEADLINE_APPROACHING:
    'Finish the work today, or tell your project manager if it will be late.',
  BUDGET_ALERT: "Review the project's expenses and remaining budget.",
  PROJECT_ASSIGNED: 'None.',
  EXPENSE_APPROVED: 'None.',
  EXPENSE_REJECTED: 'Correct the expense and submit it again.',
  AI_SUMMARY_READY: 'None.',
  DELAY_ANALYSIS_READY: 'Open the analysis and review the suggestions.',
};

/**
 * Where the button goes when a notification has no `link`: the Sprint 3 link
 * of its type. `PROJECT_ASSIGNED` has none and opens the dashboard.
 */
export function fallbackLink(
  type: NotificationType,
  projectId: string,
): string {
  const id = encodeURIComponent(projectId);
  switch (type) {
    case 'BUDGET_ALERT':
    case 'EXPENSE_APPROVED':
    case 'EXPENSE_REJECTED':
      return `/projects/${id}?tab=budget`;
    case 'AI_SUMMARY_READY':
      return `/projects/${id}?tab=insights`;
    case 'DELAY_ANALYSIS_READY':
      return `/projects/${id}?tab=analytics`;
    default:
      return '/dashboard';
  }
}

function cutCharacters(text: string, limit: number): string {
  return Array.from(text).slice(0, limit).join('');
}

/** `[MARS] <title> · <project name>`, no CR or LF, project cut to 80. */
export function notificationSubject(
  title: string,
  projectName: string,
): string {
  const project = cutCharacters(headerSafe(projectName), SUBJECT_PROJECT_LIMIT);
  return headerSafe(`[MARS] ${headerSafe(title)} · ${project}`);
}

/** `[MARS] <subject>`, no CR or LF. */
export function announcementSubject(subject: string): string {
  return headerSafe(`[MARS] ${headerSafe(subject)}`);
}

interface FooterInput {
  topicLabel: string;
  unsubscribeUrl: string;
  settingsUrl: string;
}

function footerLines(input: FooterInput): string[] {
  return [
    `You get this email because "${input.topicLabel}" emails are turned on in MARS.`,
    `Unsubscribe from these emails: ${input.unsubscribeUrl}`,
    `Email settings: ${input.settingsUrl}`,
  ];
}

function footerHtml(input: FooterInput): string {
  const link = (url: string): string =>
    `<a href="${escapeHtml(url)}" style="${LINK_STYLE}">${escapeHtml(url)}</a>`;
  return [
    renderParagraph(
      `You get this email because "${input.topicLabel}" emails are turned on in MARS.`,
    ),
    renderHtmlParagraph(
      `Unsubscribe from these emails: ${link(input.unsubscribeUrl)}`,
    ),
    renderHtmlParagraph(`Email settings: ${link(input.settingsUrl)}`),
  ].join('\n');
}

export interface NotificationEmailInput extends FooterInput {
  type: NotificationType;
  title: string;
  projectName: string;
  message: string;
  /** Absolute URL of the button. */
  buttonUrl: string;
  /** `{FRONTEND_URL}/raf-consult-logo.png`, built with `logoUrlFor`. */
  logoUrl: string;
  fromAddress?: string;
}

/** The email of one notification (contract 17.4). Pure; escapes every value. */
export function renderNotificationEmail(
  input: NotificationEmailInput,
): RenderedEmail {
  const subject = notificationSubject(input.title, input.projectName);
  const action = ACTION_REQUIRED[input.type];

  const bodyHtml = [
    renderHeading(input.title),
    renderDetail('Project', input.projectName),
    renderDetail('Update', input.message),
    renderDetail('Action required', action),
    renderButton(input.buttonUrl, BUTTON_LABEL),
    footerHtml(input),
  ].join('\n');

  const text = [
    input.title,
    '',
    `Project: ${input.projectName}`,
    `Update: ${input.message}`,
    `Action required: ${action}`,
    '',
    `${BUTTON_LABEL}: ${input.buttonUrl}`,
    '',
    ...footerLines(input),
    '',
    renderTextFooter(input.fromAddress),
    '',
  ].join('\n');

  return {
    subject,
    text,
    html: renderLayout({
      title: subject,
      logoUrl: input.logoUrl,
      fromAddress: input.fromAddress,
      bodyHtml,
    }),
  };
}

export interface AnnouncementEmailInput extends FooterInput {
  subject: string;
  /** Plain text. A blank line starts a new paragraph. */
  body: string;
  logoUrl: string;
  fromAddress?: string;
}

/** The blank-line blocks of a plain-text body. */
export function announcementParagraphs(body: string): string[] {
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);
}

/** The email of one announcement (contract 17.4). Pure; escapes every value. */
export function renderAnnouncementEmail(
  input: AnnouncementEmailInput,
): RenderedEmail {
  const subject = announcementSubject(input.subject);
  const paragraphs = announcementParagraphs(input.body);

  const bodyHtml = [
    renderHeading(input.subject),
    ...paragraphs.map((paragraph) =>
      renderHtmlParagraph(escapeHtml(paragraph).replace(/\n/g, '<br>')),
    ),
    renderParagraph(ANNOUNCEMENT_SIGN_OFF),
    footerHtml(input),
  ].join('\n');

  const text = [
    input.subject,
    '',
    ...paragraphs.flatMap((paragraph) => [paragraph, '']),
    ANNOUNCEMENT_SIGN_OFF,
    '',
    ...footerLines(input),
    '',
    renderTextFooter(input.fromAddress),
    '',
  ].join('\n');

  return {
    subject,
    text,
    html: renderLayout({
      title: subject,
      logoUrl: input.logoUrl,
      fromAddress: input.fromAddress,
      bodyHtml,
    }),
  };
}
