import { expect, test } from "@playwright/test";

test("only drawer clicks request SDK navigation, including repeat clicks", async ({
	page,
}) => {
	// Record navigation at the SDK boundary without downloading a WebContainer.
	await page.route("https://stackblitz.com/run?**", (route) =>
		route.fulfill({
			contentType: "text/html",
			headers: {
				"Cross-Origin-Embedder-Policy": "credentialless",
				"Cross-Origin-Resource-Policy": "cross-origin",
			},
			body: `<!doctype html><output></output><script>
				addEventListener("message", ({data, origin, source}) => {
					if (data?.action !== "SDK_INIT" || source !== parent) return;
					const {port1, port2} = new MessageChannel();
					port1.onmessage = ({data: {type, payload}}) => {
						if (type === "SDK_SET_PREVIEW_URL") {
							document.querySelector("output").append(payload.path + "\\n");
						}
						port1.postMessage({type, payload: {__reqid: payload.__reqid, __success: true}});
					};
					parent.postMessage({action: "SDK_INIT_SUCCESS", id: data.id, payload: {}}, origin, [port2]);
					document.querySelector("output").dataset.connected = "true";
				});
			</script>`,
		}),
	);
	await page.goto("/playground?plugins=cms&framework=nextjs&view=preview");
	const embed = page.frameLocator("iframe");
	await expect(embed.locator("output")).toHaveAttribute(
		"data-connected",
		"true",
	);

	const routes = page.getByRole("button", { name: /^Routes/ });
	const docs = page
		.getByRole("button", { name: "/pages/route-docs", exact: true })
		.first();
	for (let clicks = 1; clicks <= 2; clicks++) {
		await routes.click();
		await docs.click();
		await expect(embed.locator("output")).toHaveText(
			Array(clicks).fill("/pages/route-docs").join(" "),
		);
	}
});
