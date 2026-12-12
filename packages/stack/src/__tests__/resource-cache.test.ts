import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetModules();
});

async function renderInactiveQuery() {
	const { SHARED_QUERY_CONFIG } = await import(
		"../plugins/client/resource/errors"
	);
	vi.useFakeTimers();
	const client = new QueryClient();
	new QueryObserver(client, {
		...SHARED_QUERY_CONFIG,
		queryKey: ["posts"],
		enabled: false,
		initialData: ["published"],
	});
	return client;
}

it("keeps hydration data without retaining a server request via a timer", async () => {
	const client = await renderInactiveQuery();
	expect(vi.getTimerCount()).toBe(0);
	expect(client.getQueryData(["posts"])).toEqual(["published"]);
});

it("still removes inactive browser data after ten minutes", async () => {
	vi.stubGlobal("window", {});
	const client = await renderInactiveQuery();
	vi.advanceTimersByTime(600_000 - 1);
	expect(client.getQueryData(["posts"])).toEqual(["published"]);
	vi.advanceTimersByTime(1);
	expect(client.getQueryData(["posts"])).toBeUndefined();
});
