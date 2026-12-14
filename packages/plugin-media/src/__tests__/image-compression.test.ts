// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { compressImage } from "../client";

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("keeps the original if the browser falls back to PNG for WebP", async () => {
	const file = new File(["original"], "photo.jpg", { type: "image/jpeg" });
	const revoke = vi.fn();
	vi.stubGlobal("URL", {
		createObjectURL: () => "blob:photo",
		revokeObjectURL: revoke,
	});
	vi.stubGlobal(
		"Image",
		class {
			width = 1200;
			height = 600;
			onload!: () => void;
			set src(_url: string) {
				this.onload();
			}
		},
	);
	const drawImage = vi.fn();
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
		drawImage,
	} as unknown as CanvasRenderingContext2D);
	vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
		done(new Blob(["png"], { type: "image/png" })),
	);
	expect(
		await compressImage(file, { outputFormat: "image/webp", maxWidth: 800 }),
	).toBe(file);
	expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 400);
	expect(revoke).toHaveBeenCalledWith("blob:photo");
});
