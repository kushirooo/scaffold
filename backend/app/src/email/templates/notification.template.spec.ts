import type { NotificationType } from '../../generated/prisma/client.js';
import {
  ACTION_REQUIRED,
  announcementParagraphs,
  announcementSubject,
  fallbackLink,
  notificationSubject,
  renderAnnouncementEmail,
  renderNotificationEmail,
  type AnnouncementEmailInput,
  type NotificationEmailInput,
} from './notification.template.js';
import { MARS_NAVY } from './render.js';

const LOGO_URL = 'https://portal.rafconsult.test/raf-consult-logo.png';
const UNSUBSCRIBE = 'https://portal.rafconsult.test/unsubscribe?token=abc.def';
const SETTINGS = 'https://portal.rafconsult.test/settings/notifications';

const INPUT: NotificationEmailInput = {
  type: 'TASK_ASSIGNED',
  title: 'New task assigned',
  projectName: 'Taman Ilmu School Block A',
  message:
    'Nur Aisyah assigned you "Pour slab, Block A" in Taman Ilmu School Block A. Due 14 Jan 2027.',
  buttonUrl: 'https://portal.rafconsult.test/projects/p1/tasks/t1',
  topicLabel: 'New task assigned',
  unsubscribeUrl: UNSUBSCRIBE,
  settingsUrl: SETTINGS,
  logoUrl: LOGO_URL,
  fromAddress: 'RAF CONSULT MARS <no-reply@rafconsult.test>',
};

const ANNOUNCEMENT: AnnouncementEmailInput = {
  subject: 'Office closed on 1 January',
  body: "The office is closed on 1 January for New Year's Day.\n\nSite work continues as planned.",
  topicLabel: 'Announcements',
  unsubscribeUrl: UNSUBSCRIBE,
  settingsUrl: SETTINGS,
  logoUrl: LOGO_URL,
};

function expectSafeShell(html: string): void {
  expect(html.match(/<img\b/gi)).toHaveLength(1);
  expect(html).toContain(
    `<img src="${LOGO_URL}" alt="RAF CONSULT" width="67" height="56"`,
  );
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<style/i);
  expect(html).not.toMatch(/<link/i);
  expect(html).toContain(MARS_NAVY);
}

describe('renderNotificationEmail (contract 17.4)', () => {
  it('builds the subject `[MARS] <title> · <project name>`', () => {
    expect(renderNotificationEmail(INPUT).subject).toBe(
      '[MARS] New task assigned · Taman Ilmu School Block A',
    );
  });

  it('removes CR and LF from the subject and cuts the project to 80 characters', () => {
    const subject = notificationSubject(
      'Budget alert',
      `Evil\r\nBcc: x@y.test ${'p'.repeat(200)}`,
    );
    expect(subject).not.toMatch(/[\r\n]/);
    const project = subject.slice('[MARS] Budget alert · '.length);
    expect(Array.from(project)).toHaveLength(80);
    expect(project.startsWith('Evil Bcc: x@y.test')).toBe(true);
  });

  it('shows the heading, the three lines, the button and the footer', () => {
    const { text, html } = renderNotificationEmail(INPUT);

    expect(text).toContain('New task assigned\n');
    expect(text).toContain('Project: Taman Ilmu School Block A');
    expect(text).toContain(`Update: ${INPUT.message}`);
    expect(text).toContain(
      'Action required: Open the task and plan it before the due date.',
    );
    expect(text).toContain(`Open in MARS: ${INPUT.buttonUrl}`);
    expect(text).toContain(
      'You get this email because "New task assigned" emails are turned on in MARS.',
    );
    expect(text).toContain(`Unsubscribe from these emails: ${UNSUBSCRIBE}`);
    expect(text).toContain(`Email settings: ${SETTINGS}`);

    expect(html).toContain('<h1');
    expect(html).toContain('Open in MARS');
    expect(html).toContain(`href="${INPUT.buttonUrl}"`);
    expect(html).toContain(`href="${UNSUBSCRIBE}"`);
    expect(html).toContain(`href="${SETTINGS}"`);
    expectSafeShell(html);
  });

  it('escapes every value in the HTML copy', () => {
    const { html, text } = renderNotificationEmail({
      ...INPUT,
      title: '<b>Title</b>',
      projectName: '<script>alert(1)</script>',
      message: 'Update "quoted" & <i>tagged</i>',
      unsubscribeUrl: 'https://portal.rafconsult.test/u?token=a&b="x"',
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Title</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('token=a&amp;b=&quot;x&quot;');
    // The plain-text copy is text and keeps the characters as written.
    expect(text).toContain('Project: <script>alert(1)</script>');
  });

  it.each<[NotificationType, string]>([
    ['TASK_ASSIGNED', 'Open the task and plan it before the due date.'],
    ['MILESTONE_UPDATE', 'Check the milestone and its remaining tasks.'],
    [
      'DEADLINE_APPROACHING',
      'Finish the work today, or tell your project manager if it will be late.',
    ],
    ['BUDGET_ALERT', "Review the project's expenses and remaining budget."],
    ['PROJECT_ASSIGNED', 'None.'],
    ['EXPENSE_APPROVED', 'None.'],
    ['EXPENSE_REJECTED', 'Correct the expense and submit it again.'],
    ['AI_SUMMARY_READY', 'None.'],
    ['DELAY_ANALYSIS_READY', 'Open the analysis and review the suggestions.'],
  ])('says what to do for %s', (type, action) => {
    expect(ACTION_REQUIRED[type]).toBe(action);
    expect(renderNotificationEmail({ ...INPUT, type }).text).toContain(
      `Action required: ${action}`,
    );
  });

  it('uses the Sprint 3 link of the type when the notification has none', () => {
    expect(fallbackLink('PROJECT_ASSIGNED', 'p1')).toBe('/dashboard');
    expect(fallbackLink('BUDGET_ALERT', 'p1')).toBe('/projects/p1?tab=budget');
    expect(fallbackLink('EXPENSE_APPROVED', 'p1')).toBe(
      '/projects/p1?tab=budget',
    );
    expect(fallbackLink('EXPENSE_REJECTED', 'p1')).toBe(
      '/projects/p1?tab=budget',
    );
    expect(fallbackLink('AI_SUMMARY_READY', 'p1')).toBe(
      '/projects/p1?tab=insights',
    );
    expect(fallbackLink('DELAY_ANALYSIS_READY', 'p1')).toBe(
      '/projects/p1?tab=analytics',
    );
  });
});

describe('renderAnnouncementEmail (contract 17.4)', () => {
  it('builds the subject `[MARS] <subject>` without CR or LF', () => {
    expect(renderAnnouncementEmail(ANNOUNCEMENT).subject).toBe(
      '[MARS] Office closed on 1 January',
    );
    expect(announcementSubject('Line one\r\nBcc: evil@x.test')).toBe(
      '[MARS] Line one Bcc: evil@x.test',
    );
  });

  it('writes one paragraph per blank-line block, escaped, then the sign-off', () => {
    const { html, text } = renderAnnouncementEmail({
      ...ANNOUNCEMENT,
      body: 'First <b>block</b>\nsecond line\n\n\nSecond & last',
    });

    expect(announcementParagraphs('a\n\nb\r\n\r\nc\nd')).toEqual([
      'a',
      'b',
      'c\nd',
    ]);
    expect(html.match(/<p /g)?.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('First &lt;b&gt;block&lt;/b&gt;<br>second line');
    expect(html).toContain('Second &amp; last');
    expect(html).not.toContain('<b>block</b>');
    expect(html).toContain('Sent by the RAF CONSULT admin team.');
    expect(text).toContain('First <b>block</b>\nsecond line\n\nSecond & last');
    expect(text).toContain('Sent by the RAF CONSULT admin team.');
    expectSafeShell(html);
  });

  it('has the footer with the Announcements topic', () => {
    const { text } = renderAnnouncementEmail(ANNOUNCEMENT);
    expect(text).toContain(
      'You get this email because "Announcements" emails are turned on in MARS.',
    );
    expect(text).toContain(`Unsubscribe from these emails: ${UNSUBSCRIBE}`);
    expect(text).toContain(`Email settings: ${SETTINGS}`);
  });
});
