// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MediaPickerGrid } from "../client/components";

it("selects an authorized version without a provider or a second request", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const container = document.createElement("div");
	const root = createRoot(container);
	const select = vi.fn();
	const photo = {
		id: "p",
		filename: "sun.png",
		originalName: "sun.png",
		mimeType: "image/png",
		createdAt: "2026-03-02",
		size: 63138,
		url: "/private/2.png",
		version: 2,
	};
	try {
		await act(async () => {
			root.render(
				<MediaPickerGrid
					assets={[photo, { ...photo, id: "c", mimeType: "text/csv" }]}
					selectedIds={["p"]}
					onSelect={select}
					accept={["image/*"]}
				/>,
			);
		});
		const buttons = container.querySelectorAll("button");
		expect(buttons).toHaveLength(1);
		expect(container.textContent).toBe("sun.png 63.1 KB");
		expect(buttons[0]?.getAttribute("aria-label")).toBe("sun.png 63.1 KB");
		expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
		expect(container.querySelector("img")?.getAttribute("src")).toBe(photo.url);
		buttons[0]?.click();
		expect(select).toHaveBeenCalledWith(photo);
	} finally {
		await act(async () => root.unmount());
		vi.unstubAllGlobals();
	}
});
