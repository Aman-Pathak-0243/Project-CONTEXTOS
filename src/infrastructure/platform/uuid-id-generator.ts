import { type IdGenerator } from '@application';

/** IdGenerator adapter backed by the platform's cryptographically-strong UUID generator. */
export class UuidIdGenerator implements IdGenerator {
  nextId(): string {
    return crypto.randomUUID();
  }
}
