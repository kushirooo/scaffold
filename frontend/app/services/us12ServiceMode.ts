import type { SystemRole } from '../types/auth';
import type { AssistantService } from '../types/assistant';
import type { PolicyService } from '../types/policy';
import { apiAssistantService } from './assistantService';
import { getMockAssistantService } from './assistantMockService';
import { apiPolicyService } from './policyService';
import { getMockPolicyService } from './policyMockService';

export type Us12ServiceMode = 'mock' | 'api';

/** Mock mode is the safe local default. API failures are surfaced by the API service. */
export const US12_SERVICE_MODE: Us12ServiceMode =
  process.env.NEXT_PUBLIC_US12_SERVICE_MODE === 'api' ? 'api' : 'mock';

export function getAssistantService(
  role: SystemRole,
  mode: Us12ServiceMode = US12_SERVICE_MODE,
): AssistantService {
  return mode === 'api' ? apiAssistantService : getMockAssistantService(role);
}

export function getPolicyService(
  role: SystemRole,
  mode: Us12ServiceMode = US12_SERVICE_MODE,
): PolicyService {
  return mode === 'api' ? apiPolicyService : getMockPolicyService(role);
}

export function isUs12DemoMode(mode: Us12ServiceMode = US12_SERVICE_MODE): boolean {
  return mode === 'mock';
}
