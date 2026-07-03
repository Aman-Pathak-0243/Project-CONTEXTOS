import { type IdGenerator } from '@application';

/** A deterministic IdGenerator test double producing predictable ids (ADR-0007; TESTING.md). */
export class SequentialIdGenerator implements IdGenerator {
  private count = 0;

  constructor(private readonly prefix = 'id') {}

  nextId(): string {
    this.count += 1;
    return `${this.prefix}-${this.count}`;
  }
}
