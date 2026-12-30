import { FactRegistry } from '../ai/guardrails/fact-registry.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { addSystemGuideContext } from './system-guide.js';

const pm: AuthenticatedUser = {
  id: 'pm-1',
  email: 'pm@test.local',
  fullName: 'PM User',
  role: 'PROJECT_MANAGER',
};

const worker: AuthenticatedUser = {
  id: 'worker-1',
  email: 'worker@test.local',
  fullName: 'Worker User',
  role: 'WORKER',
};

describe('addSystemGuideContext', () => {
  it('adds project-health guide for both PM and Worker', () => {
    for (const user of [pm, worker]) {
      const registry = new FactRegistry();
      addSystemGuideContext(user, 'What does green health mean?', [], registry);
      expect(registry.size).toBe(1);
      expect(registry.get('F1')?.type).toBe('SYSTEM_GUIDE');
      expect(registry.get('F1')?.text).toContain('Green (On Track)');
      expect(registry.resolve('F1')?.label).toBe('System guide · Project health');
    }
  });

  it('adds project-health guide on a vague follow-up when last assistant reply mentioned a health color', () => {
    const registry = new FactRegistry();
    addSystemGuideContext(
      pm,
      'What does that mean?',
      [
        {
          role: 'ASSISTANT',
          text: 'UTM Bus Stop is active and on track (Green).',
        },
      ],
      registry,
    );
    expect(registry.size).toBe(1);
    expect(registry.resolve('F1')?.id).toBe('project-health');
  });

  it('adds budget-alerts guide for PM only, never Worker', () => {
    const pmRegistry = new FactRegistry();
    addSystemGuideContext(
      pm,
      'What does budget alert BELOW_25 mean?',
      [],
      pmRegistry,
    );
    expect(pmRegistry.size).toBe(1);
    expect(pmRegistry.resolve('F1')?.id).toBe('budget-alerts');

    const workerRegistry = new FactRegistry();
    addSystemGuideContext(
      worker,
      'What does budget alert BELOW_25 mean?',
      [],
      workerRegistry,
    );
    expect(workerRegistry.size).toBe(0);
  });

  it.each([
    'What is the capital of France?',
    'Is it a sunny day in Penang?',
    'Tell me a joke about cats',
    'What is 1 + 2?',
    'Give me a recipe for nasi lemak.',
  ])('adds zero facts for off-topic question: %s', (question) => {
    const registry = new FactRegistry();
    addSystemGuideContext(pm, question, [], registry);
    expect(registry.size).toBe(0);
  });

  it('does not trigger project-health guide on unrelated "What is..." question even after a Green reply', () => {
    const registry = new FactRegistry();
    addSystemGuideContext(
      pm,
      'What is the capital of France?',
      [
        {
          role: 'ASSISTANT',
          text: 'UTM Bus Stop is active and on track (Green).',
        },
      ],
      registry,
    );
    expect(registry.size).toBe(0);
  });
});
