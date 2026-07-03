// Public surface of the Application layer: ports (contracts the core owns), DTOs, and use cases.
// Depends on Domain only (ADR-0001). Infrastructure implements the ports; Presentation invokes
// the use cases; the composition root wires them together.

// Ports
export { type Clock } from './ports/clock';
export { type IdGenerator } from './ports/id-generator';
export { type ContextRepository } from './ports/context-repository';
export { type RetrievalService } from './ports/retrieval-service';
export { type MetricsSink } from './ports/metrics-sink';

// DTOs
export { type RetrievalQuery, DEFAULT_RETRIEVAL_LIMIT } from './dto/retrieval-query';
export {
  type RetrievalMatch,
  type RetrievalResult,
  type RetrievalSession,
} from './dto/retrieval-result';
export { type MetricEvent, type NorthStarSnapshot, computeNorthStar } from './dto/metrics';
export { type TagCount } from './dto/tag-count';

// Use cases
export { CaptureContext, type CaptureContextCommand } from './use-cases/capture-context';
export { RetrieveContext } from './use-cases/retrieve-context';
export {
  RecordRetrievalOutcome,
  type RecordRetrievalOutcomeCommand,
} from './use-cases/record-retrieval-outcome';
export { GetNorthStar } from './use-cases/get-north-star';
export { ListRecentContexts } from './use-cases/list-recent-contexts';
export { UpdateContext, type UpdateContextCommand } from './use-cases/update-context';
export { LinkContexts, type LinkContextsCommand } from './use-cases/link-contexts';
export { UnlinkContexts, type UnlinkContextsCommand } from './use-cases/unlink-contexts';
export {
  ListRelatedContexts,
  type ListRelatedContextsQuery,
} from './use-cases/list-related-contexts';
export {
  FindLinkTargets,
  type FindLinkTargetsQuery,
  DEFAULT_LINK_TARGET_LIMIT,
} from './use-cases/find-link-targets';
export { ListBacklinks, type ListBacklinksQuery } from './use-cases/list-backlinks';
export { ListTags } from './use-cases/list-tags';
export { ListContextsByTag, type ListContextsByTagQuery } from './use-cases/list-contexts-by-tag';
