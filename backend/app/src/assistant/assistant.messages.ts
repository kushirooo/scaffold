/** Contract 17.2 messages that the US12 DTOs and services use. */
export const ASSISTANT_MESSAGES = {
  /** Not registered in `MESSAGE_CODES`: a plain `VALIDATION_FAILED`. */
  questionRequired: 'Enter a question.',
  questionTooLong: 'Questions must be 1,000 characters or fewer.',
  invalidId: 'The identifier is not valid.',
  invalidStatus: 'Select a valid status.',
  invalidPolicyCategory: 'Select a valid policy category.',
  tooManyImages: 'A policy can have at most 10 images.',
  alreadyEscalated: 'This answer has already been sent to an admin.',
  escalationClosed: 'This question already has a reply.',
  /** The messages below are not registered: a plain `VALIDATION_FAILED`. */
  invalidSearch: 'Search must be 2 to 100 characters.',
  invalidNote: 'The note must be 500 characters or fewer.',
  invalidReply: 'Enter a reply of 1 to 2,000 characters.',
  invalidTitle: 'Enter a title of 1 to 200 characters.',
  invalidBody: 'Enter a body of 1 to 20,000 characters.',
  invalidCaption: 'The caption must be 200 characters or fewer.',
  nothingToUpdate: 'Provide at least one field to update.',
  forbidden: 'You do not have permission to do this.',
  notFound: 'The item was not found.',
} as const;

export const POLICY_CATEGORIES = [
  'SAFETY',
  'QUALITY',
  'HR',
  'FINANCE',
  'PROJECT_DELIVERY',
  'GENERAL',
] as const;
export const POLICY_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export const ESCALATION_STATUSES = ['OPEN', 'ANSWERED'] as const;
