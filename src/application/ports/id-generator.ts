/**
 * Identity source. Use cases obtain new identifiers here rather than calling `crypto` directly,
 * keeping them pure and deterministically testable (ADR-0001). Returns a raw string; the domain
 * brands it into a ContextId (or uses it as a session id). The test double is a deterministic
 * sequential generator.
 */
export interface IdGenerator {
  /** A fresh, unique identifier (e.g. a UUID v4). */
  nextId(): string;
}
