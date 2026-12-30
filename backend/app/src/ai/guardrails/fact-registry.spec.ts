import { FactRegistry } from './fact-registry.js';

describe('FactRegistry', () => {
  it('hands out F1, F2, … in order', () => {
    const registry = new FactRegistry();
    expect(registry.add('PROJECT', 'Project "A".')).toBe('F1');
    expect(registry.add('TASK', 'Task "B".')).toBe('F2');
    expect(registry.add('TASK', 'Task "C".')).toBe('F3');
    expect(registry.size).toBe(3);
  });

  it('lists facts with id, type and text only, never a database ID', () => {
    const registry = new FactRegistry();
    registry.add('TASK', 'Task "B".', {
      recordType: 'TASK',
      id: 'db-uuid-1',
      projectId: 'db-uuid-2',
    });

    const facts = registry.facts();
    expect(facts).toEqual([{ id: 'F1', type: 'TASK', text: 'Task "B".' }]);
    expect(Object.keys(facts[0] ?? {}).sort()).toEqual(['id', 'text', 'type']);
    expect(JSON.stringify(facts)).not.toContain('db-uuid');
  });

  it('maps a fact ID back to its record', () => {
    const registry = new FactRegistry();
    const id = registry.add('TASK', 'Task', {
      recordType: 'TASK',
      id: 'db-uuid-1',
      projectId: 'db-uuid-2',
    });

    expect(registry.resolve(id)).toEqual({
      recordType: 'TASK',
      id: 'db-uuid-1',
      projectId: 'db-uuid-2',
    });
    expect(registry.resolve('F99')).toBeUndefined();
  });

  it('has no record for a fact added without a ref', () => {
    const registry = new FactRegistry();
    const id = registry.add('INDICATOR', '3 tasks are overdue.');
    expect(registry.has(id)).toBe(true);
    expect(registry.resolve(id)).toBeUndefined();
  });

  it('answers has and get', () => {
    const registry = new FactRegistry();
    registry.add('MILESTONE', 'Milestone "M".');

    expect(registry.has('F1')).toBe(true);
    expect(registry.has('F2')).toBe(false);
    expect(registry.get('F1')).toEqual({
      id: 'F1',
      type: 'MILESTONE',
      text: 'Milestone "M".',
    });
    expect(registry.get('F2')).toBeUndefined();
  });

  it('sanitises text and caps records at 300 characters', () => {
    const registry = new FactRegistry();
    registry.add('TASK', `Task\n\u0000${'a'.repeat(400)}`);

    const text = registry.get('F1')?.text ?? '';
    expect(text).toHaveLength(300);
    expect(text.endsWith('…')).toBe(true);
    expect(text).not.toContain('\n');
  });

  it.each([
    'POLICY',
    'POLICY_IMAGE',
    'RECEIPT',
    'ADMIN_REPLY',
    'SYSTEM_GUIDE',
  ] as const)('caps %s passages at 1,200 characters', (type) => {
    const registry = new FactRegistry();
    registry.add(type, 'b'.repeat(2000));
    expect(registry.get('F1')?.text).toHaveLength(1200);

    registry.add(type, 'b'.repeat(1000));
    expect(registry.get('F2')?.text).toHaveLength(1000);
  });

  it('redacts PII automatically when adding a fact', () => {
    const registry = new FactRegistry();
    registry.add(
      'DELAY_LOG',
      'Called ahmed@test.com at 012-3456789 (NRIC 880505-10-1234, id 123e4567-e89b-12d3-a456-426614174000).',
    );
    expect(registry.get('F1')?.text).toBe(
      'Called [email] at [phone] (NRIC [nric], id [id]).',
    );
  });

  it('does not let a caller change a stored fact through a returned copy', () => {
    const registry = new FactRegistry();
    registry.add('TASK', 'original');
    registry.facts()[0]!.text = 'changed';
    expect(registry.get('F1')?.text).toBe('original');
  });

  it('estimates the size of the facts in characters', () => {
    const registry = new FactRegistry();
    expect(registry.estimateChars()).toBe(0);

    registry.add('TASK', 'a'.repeat(100));
    const one = registry.estimateChars();
    expect(one).toBeGreaterThan(100);

    registry.add('TASK', 'a'.repeat(100));
    expect(registry.estimateChars()).toBeGreaterThan(one * 1.9);
  });

  describe('fitToBudget', () => {
    const byType = (fact: { type: string }): number =>
      ({ PROJECT: 100, TASK: 50, DELAY_LOG: 10 })[fact.type] ?? 0;

    function filled(): FactRegistry {
      const registry = new FactRegistry();
      registry.add('PROJECT', 'p'.repeat(100), {
        recordType: 'PROJECT',
        id: 'db-1',
      });
      registry.add('DELAY_LOG', 'd'.repeat(100), {
        recordType: 'DELAY_LOG',
        id: 'db-2',
      });
      registry.add('TASK', 't'.repeat(100), { recordType: 'TASK', id: 'db-3' });
      registry.add('DELAY_LOG', 'e'.repeat(100), {
        recordType: 'DELAY_LOG',
        id: 'db-4',
      });
      return registry;
    }

    it('does nothing when the facts already fit', () => {
      const registry = filled();
      expect(registry.fitToBudget(registry.estimateChars(), byType)).toEqual(
        [],
      );
      expect(registry.size).toBe(4);
    });

    it('drops the lowest priority first, newest first among equals, and returns the IDs', () => {
      const registry = filled();
      const oneFactLess = registry.estimateChars() - 100;

      expect(registry.fitToBudget(oneFactLess, byType)).toEqual(['F4']);
      expect(registry.has('F4')).toBe(false);
      expect(registry.has('F2')).toBe(true);
    });

    it('keeps dropping until the facts fit', () => {
      const registry = filled();
      const dropped = registry.fitToBudget(
        registry.estimateChars() - 300,
        byType,
      );

      // Needs three facts removed: the two DELAY_LOGs (newest first), then TASK.
      expect(dropped).toEqual(['F4', 'F2', 'F3']);
      expect(registry.estimateChars()).toBeLessThanOrEqual(
        filled().estimateChars() - 300,
      );
      expect(registry.size).toBe(1);
    });

    it('reports dropped facts as gone: has, get, resolve and facts', () => {
      const registry = filled();
      registry.fitToBudget(registry.estimateChars() - 100, byType);

      expect(registry.has('F4')).toBe(false);
      expect(registry.get('F4')).toBeUndefined();
      expect(registry.resolve('F4')).toBeUndefined();
      expect(registry.facts().map((fact) => fact.id)).toEqual([
        'F1',
        'F2',
        'F3',
      ]);
      expect(registry.resolve('F3')).toEqual({
        recordType: 'TASK',
        id: 'db-3',
      });
    });

    it('keeps IDs stable and never reuses a dropped ID', () => {
      const registry = filled();
      registry.fitToBudget(registry.estimateChars() - 100, byType);

      expect(registry.add('TASK', 'new')).toBe('F5');
      expect(registry.has('F4')).toBe(false);
    });

    it('can drop everything for a zero budget', () => {
      const registry = filled();
      expect(registry.fitToBudget(0, byType)).toHaveLength(4);
      expect(registry.size).toBe(0);
      expect(registry.estimateChars()).toBe(0);
    });

    it('drops the highest-priority fact last', () => {
      const registry = filled();
      const dropped = registry.fitToBudget(
        registry.estimateChars() - 300,
        byType,
      );

      expect(dropped).not.toContain('F1');
      expect(registry.has('F1')).toBe(true);
    });
  });
});
