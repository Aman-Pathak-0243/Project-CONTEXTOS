import {
  err,
  ok,
  updateContextObject,
  NotFoundError,
  type ContextId,
  type ContextObject,
  type RelationshipKind,
  type Result,
  type ValidationError,
} from '@domain';
import { type ContextRepository } from '../ports/context-repository';
import { type Clock } from '../ports/clock';

/** The user's intent to remove one directed edge from a captured object. */
export type UnlinkContextsCommand = {
  readonly sourceId: ContextId;
  readonly targetId: ContextId;
  readonly kind: RelationshipKind;
};

/**
 * Remove a relationship edge from the source object and re-save it. Removing an edge that does
 * not exist is a no-op returning the unchanged object (idempotent, and `updatedAt` is not bumped
 * for a change that changed nothing).
 */
export class UnlinkContexts {
  constructor(
    private readonly deps: {
      readonly repository: ContextRepository;
      readonly clock: Clock;
    },
  ) {}

  async execute(
    command: UnlinkContextsCommand,
  ): Promise<Result<ContextObject, ValidationError | NotFoundError>> {
    const source = await this.deps.repository.findById(command.sourceId);
    if (source === null) {
      return err(new NotFoundError('The Context Object no longer exists', command.sourceId));
    }

    const remaining = source.relationships.filter(
      (rel) => !(rel.kind === command.kind && rel.targetId === command.targetId),
    );
    if (remaining.length === source.relationships.length) {
      return ok(source);
    }

    const updated = updateContextObject(
      source,
      { relationships: remaining },
      this.deps.clock.now(),
    );
    if (!updated.ok) {
      return err(updated.error);
    }

    await this.deps.repository.save(updated.value);
    return ok(updated.value);
  }
}
