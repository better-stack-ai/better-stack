// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createClientStack } from "@btst/stack/client";
import { StackProvider } from "@btst/stack/context";
import { expect, it, vi } from "vitest";
import { searchClientPlugin } from "../client/plugin";
import { SearchPage } from "../client/components/pages/search-page.internal";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

it.each(["request", "body", "unlimited"])(
	"bounds Search only when configured and gives retry a new deadline (%s)",
	async (phase) => {
		vi.useFakeTimers();
		const requestTimeoutMs = 500;
		const queryClient = new QueryClient();
		const stack = createClientStack({
			api: { baseURL: "https://app.test", basePath: "/api/data" },
			site: { baseURL: "https://app.test", basePath: "/pages" },
			queryClient,
			plugins: { search: searchClientPlugin() },
		});
		const host = document.createElement("div");
		const root = createRoot(host);
		const params = new URLSearchParams("q=chapter&sources=docs");
		const signals: AbortSignal[] = [];
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation((url, init) => {
				expect(new URL(String(url)).searchParams.get("sources")).toBe("docs");
				const signal = init!.signal!;
				signals.push(signal);
				const response = Response.json({
					items: [],
					sources: [{ id: "docs", label: "Docs" }],
					page: 1,
					limit: 20,
					hasMore: false,
					nextPage: null,
					truncated: false,
				});
				if (signals.length > 2) return Promise.resolve(response);
				const stalled = new Promise<never>((_, reject) => {
					signal.addEventListener("abort", () => reject(signal.reason));
				});
				if (phase !== "body") return stalled;
				vi.spyOn(response, "text").mockReturnValue(stalled);
				return Promise.resolve(response);
			});
		const advance = (ms: number) =>
			act(async () => {
				await vi.advanceTimersByTimeAsync(ms);
			});
		try {
			await act(async () => {
				root.render(
					<QueryClientProvider client={queryClient}>
						<StackProvider
							stack={stack}
							initialIdentity={null}
							router={{
								navigate: vi.fn(),
								getSearchParams: () => params,
								setSearchParams: vi.fn(),
							}}
							overrides={
								phase === "unlimited" ? {} : { search: { requestTimeoutMs } }
							}
						>
							<SearchPage />
						</StackProvider>
					</QueryClientProvider>,
				);
			});
			await advance(requestTimeoutMs - 1);
			expect(signals[0]?.aborted).toBe(false);
			expect(host.querySelector('[role="status"]')?.textContent).toBe(
				"Searching…",
			);
			await advance(2);
			expect(fetch).toHaveBeenCalledOnce();
			if (phase === "unlimited") {
				await advance(60_000);
				expect(signals[0].aborted).toBe(false);
				expect(host.querySelector('[role="alert"]')).toBeNull();
				return;
			}
			for (let attempt = 0; attempt < 2; attempt++) {
				expect(signals[attempt].aborted).toBe(true);
				expect(host.querySelector('[role="alert"]')).not.toBeNull();
				const retry = host.querySelector<HTMLButtonElement>("button");
				expect(retry?.textContent).toBe("Retry search");
				await act(async () => retry!.click());
				await advance(requestTimeoutMs - 1);
				expect(fetch).toHaveBeenCalledTimes(attempt + 2);
				expect(signals[attempt + 1].aborted).toBe(false);
				await advance(2);
			}
			expect(signals[2].aborted).toBe(false);
			expect(host.querySelector("input")?.value).toBe("chapter");
			expect(host.querySelector('[role="status"]')?.textContent).toBe(
				"No results found.",
			);
		} finally {
			await act(async () => root.unmount());
			queryClient.clear();
			vi.restoreAllMocks();
			vi.useRealTimers();
		}
	},
);
