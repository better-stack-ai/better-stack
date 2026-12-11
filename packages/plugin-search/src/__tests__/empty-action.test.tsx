// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SearchStatus } from "../client/components/search-results";
import type { SearchResponse } from "../types";

const response: SearchResponse = {
	items: [],
	sources: [],
	page: 1,
	limit: 20,
	hasMore: false,
	nextPage: null,
	truncated: false,
};

describe("empty search actions", () => {
	const props = {
		query: "missing chapter",
		data: response,
		loading: false,
		error: null,
		onRetry: vi.fn(),
	};

	it("places the action after the announcement and passes the completed query", () => {
		const renderEmptyAction = vi.fn((query: string) => (
			<a href="/topics">{query}</a>
		));
		const host = document.createElement("div");
		host.innerHTML = renderToStaticMarkup(
			<SearchStatus {...props} renderEmptyAction={renderEmptyAction} />,
		);
		const status = host.querySelector('[role="status"]');
		expect(status?.textContent).toBe("No results found.");
		expect(status?.nextElementSibling?.textContent).toBe("missing chapter");
		expect(renderEmptyAction).toHaveBeenCalledWith("missing chapter");
	});

	it("does not offer actions for blank, pending, failed, unavailable or populated searches", () => {
		const renderEmptyAction = vi.fn(() => <a href="/topics">Browse topics</a>);
		const item = {
			key: "docs:one",
			sourceId: "docs",
			resourceId: "one",
			sourceLabel: "Docs",
			title: "Chapter",
			href: "/chapter",
			snippet: "",
		};
		for (const state of [
			{ query: " " },
			{ loading: true },
			{ error: new Error("offline") },
			{ data: undefined },
			{ data: { ...response, items: [item] } },
		]) {
			renderToStaticMarkup(
				<SearchStatus
					{...props}
					{...state}
					renderEmptyAction={renderEmptyAction}
				/>,
			);
		}
		expect(renderEmptyAction).not.toHaveBeenCalled();
		expect(renderToStaticMarkup(<SearchStatus {...props} />)).toContain(
			"No results found.",
		);
	});
});
