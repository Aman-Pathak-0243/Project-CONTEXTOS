import {
  createRelationship,
  err,
  ok,
  updateContextObject,
  NotFoundError,
  ValidationError,
  type ContextId,
  type ContextObject,
  type Result,
} from '@domain';
import { type ContextRepository } from '../ports/context-repository';
import { type Clock } from '../ports/clock';

/** The user's intent to relate two captured objects with a directed, typed edge. */
export type LinkContextsCommand = {
  /** The object the edge is stored on (relationships are outgoing, PRODUCT_CONTEXT.md). */
  readonly sourceId: ContextId;
  readonly targetId: ContextId;
  /** One of RELATIONSHIP_KINDS; validated in the domain. */
  readonly kind: string;
};

/**
 * Link two Context Objects: verify both ends exist (so no dangling edge is ever written), build
 * the validated edge in the domain, and re-save the source aggregate. Linking the same pair+kind
 * twice is a true no-op: the unchanged object is returned without a save or an updatedAt bump.
 * Deliberately not instrumented — links deepen future retrieval; they are not themselves
 * retrievals (PDR-0002).
 *
 * 'supersedes' is refused for now: ARCHITECTURE §5 gives that edge lifecycle semantics (the
 * target becomes status 'superseded'), and shipping the edge without the semantics — or mutating
 * the target with no UI to undo it — would both be dishonest. Deferred as TD-0019.
 */
export class LinkContexts {
  constructor(
    private readonly deps: {
      readonly repository: ContextRepository;
      readonly clock: Clock;
    },
  ) {}

  async execute(
    command: LinkContextsCommand,
  ): Promise<Result<ContextObject, ValidationError | NotFoundError>> {
    if (command.sourceId === command.targetId) {
      return err(new ValidationError('A Context Object cannot link to itself', 'targetId'));
    }

    const source = await this.deps.repository.findById(command.sourceId);
    if (source === null) {
      return err(new NotFoundError('The Context Object no longer exists', command.sourceId));
    }
    const target = await this.deps.repository.findById(command.targetId);
    if (target === null) {
      return err(
        new NotFoundError('The linked-to Context Object no longer exists', command.targetId),
      );
    }

    const relationship = createRelationship(command.kind, command.targetId);
    if (!relationship.ok) {
      return err(relationship.error);
    }
    if (relationship.value.kind === 'supersedes') {
      return err(
        new ValidationError(
          'Superseding links are not supported yet — their lifecycle semantics ship in a later slice',
          'kind',
        ),
      );
    }

    // A true no-op, mirroring UnlinkContexts: an existing edge is returned unchanged — no save,
    // no updatedAt bump for a change that changed nothing.
    const alreadyLinked = source.relationships.some(
      (rel) => rel.kind === relationship.value.kind && rel.targetId === relationship.value.targetId,
    );
    if (alreadyLinked) {
      return ok(source);
    }

    const updated = updateContextObject(
      source,
      { relationships: [...source.relationships, relationship.value] },
      this.deps.clock.now(),
    );
    if (!updated.ok) {
      return err(updated.error);
    }

    await this.deps.repository.save(updated.value);
    return ok(updated.value);
  }
}
