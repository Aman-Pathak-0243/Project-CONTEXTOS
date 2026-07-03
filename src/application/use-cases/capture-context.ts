import {
  contextIdFromTrusted,
  createContextObject,
  createProvenance,
  createTag,
  err,
  ok,
  type ContextObject,
  type ProvenanceInput,
  type Result,
  type Tag,
  type ValidationError,
} from '@domain';
import { type ContextRepository } from '../ports/context-repository';
import { type Clock } from '../ports/clock';
import { type IdGenerator } from '../ports/id-generator';
import { type MetricsSink } from '../ports/metrics-sink';

/** The user's intent to capture a piece of knowledge (PRODUCT_CONTEXT.md: capture is intentional). */
export type CaptureContextCommand = {
  readonly title: string;
  readonly body: string;
  /** Where it came from; defaults to "manual" when omitted. */
  readonly source?: string;
  /** Why it was captured. */
  readonly rationale?: string;
  /** Free-form labels; each is normalised and validated. */
  readonly tags?: ReadonlyArray<string>;
};

const DEFAULT_SOURCE = 'manual';

/**
 * Capture a Context Object: mint identity + time through ports, build and validate the aggregate
 * in the domain, persist it via the ContextRepository, and record a content-free capture event
 * for the North Star (PDR-0005). Returns the created object, or the validation error explaining
 * why it could not be captured (an expected outcome, modelled as a value).
 */
export class CaptureContext {
  constructor(
    private readonly deps: {
      readonly repository: ContextRepository;
      readonly clock: Clock;
      readonly idGenerator: IdGenerator;
      readonly metrics: MetricsSink;
    },
  ) {}

  async execute(command: CaptureContextCommand): Promise<Result<ContextObject, ValidationError>> {
    const now = this.deps.clock.now();
    const id = contextIdFromTrusted(this.deps.idGenerator.nextId());

    const source = (command.source ?? DEFAULT_SOURCE).trim() || DEFAULT_SOURCE;
    const provenanceInput: ProvenanceInput =
      command.rationale !== undefined
        ? { source, capturedAt: now, rationale: command.rationale }
        : { source, capturedAt: now };
    const provenance = createProvenance(provenanceInput);
    if (!provenance.ok) {
      return err(provenance.error);
    }

    const tags: Tag[] = [];
    for (const raw of command.tags ?? []) {
      const tag = createTag(raw);
      if (!tag.ok) {
        return err(tag.error);
      }
      tags.push(tag.value);
    }

    const created = createContextObject({
      id,
      title: command.title,
      body: command.body,
      provenance: provenance.value,
      createdAt: now,
      updatedAt: now,
      tags,
    });
    if (!created.ok) {
      return err(created.error);
    }

    await this.deps.repository.save(created.value);
    await this.deps.metrics.record({ kind: 'context-captured', contextId: id, at: now });

    return ok(created.value);
  }
}
