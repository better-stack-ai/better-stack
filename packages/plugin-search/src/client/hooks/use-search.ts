"use client";

import { useEffect } from "react";
import {
	useQuery,
	useQueryClient,
	type QueryClient,
} from "@tanstack/react-query";
import {
	useIdentity,
	useIdentitySourceGeneration,
	usePluginOverrides,
} from "@btst/stack/context";
import {
	SHARED_QUERY_CONFIG,
	type ResourceClient,
} from "@btst/stack/plugins/client";
import { useResourceContext } from "@btst/stack/plugins/client/hooks";
import {
	createSearchQueryKeys,
	type SearchIdentityPartition,
	type SearchQueryParams,
} from "../../query-keys";
import { SEARCH_PLUGIN_ID } from "../constants";
import type { SearchPluginOverrides } from "../overrides";

function withTimeout(client: ResourceClient, ms: number): ResourceClient {
	if (!Number.isInteger(ms) || ms < 1 || ms > 2_147_483_647) {
		throw new RangeError(
			"Search requestTimeoutMs must be an integer from 1 to 2147483647.",
		);
	}
	return async (path, options) => {
		// Keep the deadline active while the client reads the response body.
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), ms);
		try {
			return await client(path, { ...options, signal: controller.signal });
		} finally {
			clearTimeout(timer);
		}
	};
}

const initialIdentityGenerations = new WeakMap<QueryClient, number>();

/** Search results are isolated and discarded when the resolved identity changes. */
export function useSearch(params: SearchQueryParams, enabled = true) {
	const { identity, isPending, error } = useIdentity();
	const generation = useIdentitySourceGeneration();
	const context = useResourceContext(SEARCH_PLUGIN_ID);
	const queryClient = useQueryClient(context.queryClient);
	const { requestTimeoutMs } =
		usePluginOverrides<SearchPluginOverrides>(SEARCH_PLUGIN_ID);
	if (!initialIdentityGenerations.has(queryClient))
		initialIdentityGenerations.set(queryClient, generation);
	const partition: SearchIdentityPartition | undefined = isPending
		? `pending:${generation}`
		: error
			? `error:${generation}`
			: initialIdentityGenerations.get(queryClient) !== generation
				? { identity, generation }
				: (identity ?? undefined);
	const partitionKey = JSON.stringify(partition);

	useEffect(() => {
		const filters = {
			queryKey: ["searchResults"],
			predicate: (query: { queryKey: readonly unknown[] }) =>
				JSON.stringify(query.queryKey[3]) !== partitionKey,
		};
		void queryClient.cancelQueries(filters);
		queryClient.removeQueries(filters);
	}, [queryClient, partitionKey]);

	const queries = createSearchQueryKeys(
		requestTimeoutMs === undefined
			? context.client
			: withTimeout(context.client, requestTimeoutMs),
		context.headers,
	);
	const result = useQuery(
		{
			...queries.searchResults.list(params, partition),
			...SHARED_QUERY_CONFIG,
			enabled: enabled && !isPending && !error,
		},
		queryClient,
	);
	return {
		...result,
		data: isPending || error ? undefined : result.data,
		error: error ?? result.error,
		isLoading: enabled && (isPending || result.isLoading),
	};
}
