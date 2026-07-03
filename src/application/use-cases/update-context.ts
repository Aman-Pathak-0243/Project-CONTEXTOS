import {
  createTag,
  err,
  ok,
  updateContextObject,
  NotFoundError,
  type ContextId,
  type ContextObject,
  type Result,
  type Tag,
  type ValidationError,
} from '@domain';
import { type ContextRepository } from '../ports/context-repository';
import { type Clock } from '../ports/clock';

/**
 * The user's intent to revise a captured object. Title, body and tags are the editable facets;
 * identity, provenance, relationships and status are preserved (provenance records the original
 * capture and never changes on edit).
 */
export type UpdateContextCommand = {
  readonly id: ContextId;
  readonly title: string;
  readonly body: string;
  /** Replaces the object's tags; each is normalised and validated. */
  readonly tags?: ReadonlyArray<string>;
};

/**
 * Edit an existing Context Object: load it, rebuild the immutable aggregate through the domain
 * (which re-enforces every invariant and bumps `updatedAt`), and persist via the repository's
 * upsert. Editing is not instrumented — the North Star counts retrievals, not maintenance
 * (PDR-0002/PDR-0005).
 */
export class UpdateContext {
  constructor(
    private readonly deps: {
      readonly repository: ContextRepository;
      readonly clock: Clock;
    },
  ) {}

  async execute(
    command: UpdateContextCommand,
  ): Promise<Result<ContextObject, ValidationError | NotFoundError>> {
    const existing = await this.deps.repository.findById(command.id);
    if (existing === null) {
      return err(new NotFoundError('The Context Object no longer exists', command.id));
    }

    // An omitted tags field means "keep the current tags"; only a present array replaces them.
    let tags: Tag[] | undefined;
    if (command.tags !== undefined) {
      tags = [];
      for (const raw of command.tags) {
        const tag = createTag(raw);
        if (!tag.ok) {
          return err(tag.error);
        }
        tags.push(tag.value);
      }
    }

    const updated = updateContextObject(
      existing,
      { title: command.title, body: command.body, ...(tags !== undefined ? { tags } : {}) },
      this.deps.clock.now(),
    );
    if (!updated.ok) {
      return err(updated.error);
    }

    await this.deps.repository.save(updated.value);
    return ok(updated.value);
  }
}
