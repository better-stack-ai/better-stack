import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "./playground",
	use: { baseURL: "http://localhost:3012" },
	webServer: {
		command:
			"pnpm -F btst-playground build && pnpm -F btst-playground exec next start --port 3012",
		url: "http://localhost:3012/playground",
	},
});
