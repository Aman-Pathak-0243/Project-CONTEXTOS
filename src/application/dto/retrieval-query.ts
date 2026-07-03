/** A retrieval request issued by the user — the read path that moves the North Star. */
export type RetrievalQuery = {
  /** The raw keyword query text. */
  readonly text: string;
  /** Maximum number of ranked matches to return. */
  readonly limit?: number;
};

/** Default page size for retrieval when a query does not specify one. */
export const DEFAULT_RETRIEVAL_LIMIT = 20;
