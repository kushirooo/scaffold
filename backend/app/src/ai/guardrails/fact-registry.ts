import { redactPii, sanitizeText } from './sanitize.js';

/** `CitationType` of the contract (section 2), plus `INDICATOR` for US11. */
export const FACT_TYPES = [
  'PROJECT',
  'TASK',
  'MILESTONE',
  'DELAY_LOG',
  'BUDGET',
  'EXPENSE',
  'RECEIPT',
  'POLICY',
  'POLICY_IMAGE',
  'ADMIN_REPLY',
  'INDICATOR',
  'SYSTEM_GUIDE',
] as const;

export type FactType = (typeof FACT_TYPES)[number];

/** Character cap of one fact text (Sprint 3 §5.3). */
export const FACT_TEXT_MAX = 300;
/** Cap for long passages: policies, policy images, receipts, admin replies, system guides. */
export const LONG_FACT_TEXT_MAX = 1200;

const LONG_FACT_TYPES: ReadonlySet<FactType> = new Set([
  'POLICY',
  'POLICY_IMAGE',
  'RECEIPT',
  'ADMIN_REPLY',
  'SYSTEM_GUIDE',
]);

/** What a fact ID maps back to. It stays on the server. */
export interface FactRef {
  recordType: string;
  id: string;
  projectId?: string;
  /**
   * What a citation of this fact shows (contract 9.3, 16.9), for example
   * `Receipt: Cement (2026-12-10)`. Never cut from the fact text.
   */
  label?: string;
}

/** A fact exactly as the model sees it, and as the frontend gets it (16.5). */
export interface Fact {
  id: string;
  type: FactType;
  text: string;
}

/**
 * Hands out fact IDs (`F1`, `F2`, …) for one AI request. The model only ever
 * sees `{ id, type, text }`; the map from a fact ID back to the database
 * record stays here, so a reply can cite facts without knowing any real ID.
 */
export class FactRegistry {
  private entries: Array<{ fact: Fact; ref?: FactRef }> = [];
  private readonly byId = new Map<string, { fact: Fact; ref?: FactRef }>();
  /** IDs are never reused, even after `fitToBudget` drops a fact. */
  private lastNumber = 0;

  /** Adds a fact. The text is sanitised and capped. Returns its ID. */
  add(type: FactType, text: string, ref?: FactRef): string {
    const max = LONG_FACT_TYPES.has(type) ? LONG_FACT_TEXT_MAX : FACT_TEXT_MAX;
    this.lastNumber += 1;
    const id = `F${this.lastNumber}`;
    const entry = {
      fact: { id, type, text: sanitizeText(redactPii(text), max) },
      ref: ref ? { ...ref } : undefined,
    };
    this.entries.push(entry);
    this.byId.set(id, entry);
    return id;
  }

  /** The facts for the data block: no database IDs. */
  facts(): Fact[] {
    return this.entries.map(({ fact }) => ({ ...fact }));
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  get(id: string): Fact | undefined {
    const entry = this.byId.get(id);
    return entry ? { ...entry.fact } : undefined;
  }

  /** The record behind a fact ID, or undefined when it was never sent. */
  resolve(id: string): FactRef | undefined {
    const ref = this.byId.get(id)?.ref;
    return ref ? { ...ref } : undefined;
  }

  get size(): number {
    return this.entries.length;
  }

  /**
   * Drops the lowest-priority facts until the facts fit in `maxChars`
   * (`estimateChars()`), so the context stays near the 6,000-token budget
   * (Sprint 3 §5.3). A higher `priority` is kept longer; among equal
   * priorities the most recently added fact goes first. Returns the dropped
   * IDs, in the order they were dropped. They are gone afterwards: `has`,
   * `get` and `resolve` no longer know them, so a reply cannot cite them.
   */
  fitToBudget(maxChars: number, priority: (fact: Fact) => number): string[] {
    const dropped: string[] = [];

    while (this.entries.length > 0 && this.estimateChars() > maxChars) {
      let victim = 0;
      let victimPriority = priority({ ...this.entries[0]!.fact });
      for (let index = 1; index < this.entries.length; index += 1) {
        const current = priority({ ...this.entries[index]!.fact });
        // `<=` makes a later entry win a tie, so the newest goes first.
        if (current <= victimPriority) {
          victim = index;
          victimPriority = current;
        }
      }

      const [removed] = this.entries.splice(victim, 1);
      if (removed) {
        this.byId.delete(removed.fact.id);
        dropped.push(removed.fact.id);
      }
    }

    return dropped;
  }

  /** Characters the facts take in the data block (about 4 per token). */
  estimateChars(): number {
    return this.entries.reduce(
      (total, { fact }) => total + JSON.stringify(fact).length + 1,
      0,
    );
  }
}
