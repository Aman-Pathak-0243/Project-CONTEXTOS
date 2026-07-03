import { createContext, useContext, type ReactNode } from 'react';
import {
  type CaptureContext,
  type FindLinkTargets,
  type GetNorthStar,
  type LinkContexts,
  type ListBacklinks,
  type ListContextsByTag,
  type ListRecentContexts,
  type ListRelatedContexts,
  type ListTags,
  type RecordRetrievalOutcome,
  type RetrieveContext,
  type UnlinkContexts,
  type UpdateContext,
} from '@application';

/** Which durable store is live behind the ContextRepository port (chosen at the composition root). */
export type StoreKind = 'sqlite' | 'indexeddb' | 'in-memory';

/**
 * The use cases the Presentation layer is allowed to invoke, plus which store is live. Components
 * depend on this application surface — never on concrete adapters (ADR-0001). The concrete wiring
 * lives in composition-root.ts.
 */
export interface AppServices {
  readonly captureContext: CaptureContext;
  readonly retrieveContext: RetrieveContext;
  readonly recordRetrievalOutcome: RecordRetrievalOutcome;
  readonly getNorthStar: GetNorthStar;
  readonly listRecentContexts: ListRecentContexts;
  readonly updateContext: UpdateContext;
  readonly linkContexts: LinkContexts;
  readonly unlinkContexts: UnlinkContexts;
  readonly listRelatedContexts: ListRelatedContexts;
  readonly findLinkTargets: FindLinkTargets;
  readonly listBacklinks: ListBacklinks;
  readonly listTags: ListTags;
  readonly listContextsByTag: ListContextsByTag;
  readonly storeKind: StoreKind;
}

const ServicesContext = createContext<AppServices | null>(null);

export function ServicesProvider({
  services,
  children,
}: {
  readonly services: AppServices;
  readonly children: ReactNode;
}): ReactNode {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** Access the wired use cases. Throws if used outside a ServicesProvider (programmer error). */
// eslint-disable-next-line react-refresh/only-export-components -- co-located hook for the services context; not a hot-reloaded component
export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (services === null) {
    throw new Error('useServices must be used within a ServicesProvider');
  }
  return services;
}
