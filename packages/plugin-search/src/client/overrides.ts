import type { ReactNode } from "react";
import type { SearchResult } from "../types";

/** Provider options for browser Search. */
export interface SearchPluginOverrides {
	/** Deadline in milliseconds for each browser search, including the response body. Unset by default. */
	requestTimeoutMs?: number;
	/** Label above the results route. */
	title?: string;
	/** Search field prompt. */
	placeholder?: string;
	/** Message shown when a completed query has no matches. */
	emptyMessage?: string;
	/** Optional action after the status of a completed search with zero matches. */
	renderEmptyAction?: (query: string) => ReactNode;
	/** Presentational row content; use the query with SearchHighlight. Search owns links/options. */
	renderResult?: (item: SearchResult, query: string) => ReactNode;
	/** Visual loading content; Search retains the accessible announcement. */
	renderLoading?: () => ReactNode;
}
