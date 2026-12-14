import { describe, expect, it } from "vitest";
import { transpileModule, ModuleKind, JsxEmit } from "typescript";
import { readFile } from "node:fs/promises";
import { buildScaffoldPlan } from "../scaffold-plan";
import { PLUGINS, PLUGIN_ROUTES } from "../constants";
import { normalizePlugins } from "../normalize-plugins";

describe("scaffold plan", () => {
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds standalone Search without source dependencies in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["search"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain(
				"search: searchBackendPlugin({ providers: [] })",
			);
			expect(source).toContain(
				"search: searchClientPlugin({ searchParams: options?.searchParams })",
			);
			expect(source).not.toMatch(/@btst\/plugin-(?:blog|cms|school|ecommerce)/);
			expect(plan.cssImports).toContain("@btst/plugin-search/css");
			expect(
				plan.extraPackages.filter((name) => name.startsWith("@btst/plugin-")),
			).toEqual(["@btst/plugin-search"]);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"wires optional Blog discovery only when Search is selected in %s",
		async (framework) => {
			const input = {
				framework,
				adapter: "memory" as const,
				alias: "@/" as const,
				cssFile: "app/globals.css",
			};
			const standalone = await buildScaffoldPlan({
				...input,
				plugins: ["blog"],
			});
			expect(
				standalone.files.map((file) => file.content).join("\n"),
			).not.toContain("@btst/plugin-search");
			const integrated = await buildScaffoldPlan({
				...input,
				plugins: ["search", "blog"],
			});
			const source = integrated.files.map((file) => file.content).join("\n");
			expect(source).toContain('sources={["blog"]}');
			expect(source).toContain("myStack.forRequest(request).operations.blog");
			expect(source).toContain("searchParams");
			expect(source).not.toContain("cmsSearchProvider");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"imports shared SearchInput in embedded public layouts in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: ["search", "blog", "form-builder", "ui-builder", "ai-chat"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const views = plan.files.filter((file) =>
				file.content.includes("<SearchInput"),
			);
			expect(views.length).toBeGreaterThanOrEqual(4);
			for (const view of views) {
				expect(view.content).toContain(
					'import { SearchInput } from "@btst/plugin-search/client/components"',
				);
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"wires Notification lifecycle bridges only for selected sources in %s",
		async (framework) => {
			const sources = [
				"comments",
				"kanban",
				"calendar",
				"feedback",
				"helpdesk",
			] as const;
			for (const source of sources) {
				const input = {
					framework,
					adapter: "kysely" as const,
					alias: "@/" as const,
					cssFile: "app/globals.css",
				};
				const plan = await buildScaffoldPlan({
					...input,
					plugins: normalizePlugins([source, "notifications"]),
				});
				const stack = plan.files.find((file) =>
					/(?:^|\/)lib\/stack\.ts$/.test(file.path),
				)!.content;
				const helper = `create${source[0]!.toUpperCase()}${source.slice(1)}NotificationHooks`;
				expect(stack).toContain(helper);
				expect(stack).toContain(`hooks: ${source}NotificationHooks`);
				expect(stack).toContain(
					"myStack.trusted.notifications.sendNotification(input)",
				);
				expect(stack).toContain(
					`{ id: "${source}", label: "${source[0]!.toUpperCase()}${source.slice(1)}" }`,
				);
				if (source === "comments")
					expect(stack).toContain("getCommentById(myStack.adapter, parentId)");
				if (source === "feedback")
					expect(stack).toContain(
						"getFeedbackVoterIds(myStack.adapter, postId)",
					);
				expect(stack).toContain("sendNotification: (input): Promise<unknown>");
				if (source === "comments")
					expect(stack).toContain(
						"getParentAuthorId: async (parentId): Promise<string | null>",
					);
				if (source === "feedback")
					expect(stack).toContain("getVoterIds: (postId): Promise<string[]>");
				if (source === "calendar")
					expect(stack).toContain("resolveAttendeeId: async () => null");
				for (const other of sources.filter((key) => key !== source))
					expect(stack).not.toContain(`${other}NotificationHooks`);
				const standalone = await buildScaffoldPlan({
					...input,
					plugins: normalizePlugins([source]),
				});
				expect(
					standalone.files.map((file) => file.content).join("\n"),
				).not.toMatch(/NotificationHooks|@btst\/plugin-notifications/);
			}
			const notificationsOnly = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["notifications"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			expect(
				notificationsOnly.files.map((file) => file.content).join("\n"),
			).not.toContain("NotificationHooks");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"preserves Calendar Affiliate and Analytics hooks with Notifications in %s",
		async (framework) => {
			for (const affiliate of [false, true]) {
				for (const analytics of [false, true]) {
					const plan = await buildScaffoldPlan({
						framework,
						adapter: "kysely",
						plugins: normalizePlugins([
							"calendar",
							"notifications",
							...(affiliate ? ["affiliate" as const] : []),
							...(analytics ? ["analytics" as const] : []),
						]),
						alias: "@/",
						cssFile: "app/globals.css",
					});
					const stack = plan.files.find((file) =>
						/(?:^|\/)lib\/stack\.ts$/.test(file.path),
					)!.content;
					expect(stack).toContain("calendarNotificationHooks");
					if (affiliate || analytics) {
						expect(stack).toContain("...calendarNotificationHooks");
						expect(stack).toContain(
							"await calendarNotificationHooks.onAfterConfirmBooking(booking, context)",
						);
					}
					if (affiliate)
						expect(stack).toContain(
							"await affiliateHooks.calendar.onAfterConfirmBooking(booking, context)",
						);
					if (analytics)
						expect(stack).toContain(
							"await analyticsHooks.calendar.onAfterConfirmBooking(booking, context)",
						);
					const calls: string[] = [];
					const lifecycle = (name: string) => ({
						onAfterConfirmBooking: async () => {
							calls.push(`${name}.confirm`);
						},
						onAfterRescheduleBooking: async () => {
							calls.push(`${name}.reschedule`);
						},
					});
					const modules = {
						"@btst/stack/api": {
							createBackendStack: (config: unknown) => config,
						},
						"@btst/adapter-kysely": { createKyselyAdapter: () => () => ({}) },
						"@btst/plugin-calendar/api": {
							calendarBackendPlugin: (options: unknown) => options,
						},
						"@btst/plugin-notifications/api": {
							notificationsBackendPlugin: () => ({}),
							createCalendarNotificationHooks: () => lifecycle("notifications"),
						},
						"@btst/plugin-affiliate/api": {
							affiliateBackendPlugin: () => ({}),
							createAffiliateConversionHooks: () => ({
								calendar: {
									onAfterConfirmBooking:
										lifecycle("affiliate").onAfterConfirmBooking,
								},
							}),
						},
						"@btst/plugin-analytics/api": {
							analyticsBackendPlugin: () => ({}),
							createAnalyticsServerHooks: () => ({
								calendar: lifecycle("analytics"),
							}),
						},
					};
					const compiled = transpileModule(stack, {
						compilerOptions: { module: ModuleKind.CommonJS },
					}).outputText;
					const exported = {} as {
						myStack: {
							plugins: {
								calendar: {
									hooks: {
										onAfterConfirmBooking: () => Promise<void>;
										onAfterRescheduleBooking: () => Promise<void>;
									};
								};
							};
						};
					};
					new Function("require", "exports", compiled)(
						(name: keyof typeof modules) => modules[name],
						exported,
					);
					await exported.myStack.plugins.calendar.hooks.onAfterConfirmBooking();
					await exported.myStack.plugins.calendar.hooks.onAfterRescheduleBooking();
					expect(calls).toEqual([
						...(affiliate ? ["affiliate.confirm"] : []),
						...(analytics ? ["analytics.confirm"] : []),
						"notifications.confirm",
						...(analytics ? ["analytics.reschedule"] : []),
						"notifications.reschedule",
					]);
				}
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"installs the standalone Notifications owner and routes in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["notifications"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-notifications/api");
			expect(source).toContain("@btst/plugin-notifications/client");
			expect(source).toContain(
				'categories: [{ id: "updates", label: "Updates" }]',
			);
			expect(source).toContain("notificationsPermissions");
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/plugin-notifications": "1.1.1-beta.0",
			});
			expect(plan.cssImports).toContain("@btst/plugin-notifications/css");
			expect(source).not.toMatch(/@btst\/plugin-(?:blog|newsletter)/);
			expect(PLUGIN_ROUTES.notifications).toEqual([
				"/pages/notifications",
				"/pages/notifications/preferences",
			]);
		},
	);

	it.each(
		(["nextjs", "react-router", "tanstack"] as const).flatMap((framework) =>
			[false, true].map((notifications) => ({ framework, notifications })),
		),
	)(
		"wires opt-in Feedback and Helpdesk bridges in $framework with notifications=$notifications",
		async ({ framework, notifications }) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: [
					"feedback",
					"comments",
					"kanban",
					"helpdesk",
					"crm",
					"ai-chat",
					...(notifications ? ["notifications" as const] : []),
				],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain('resourceType="feedback-post"');
			expect(source).toContain(
				'"feedback-post": (slug) => `/pages/feedback/${encodeURIComponent(slug)}`',
			);
			expect(source).toContain(
				"kanbanTaskSlot: (post) => <FeedbackKanbanTask post={post} />",
			);
			expect(source).toContain("useLinkFeedbackKanbanTask");
			expect(source).toContain("operations.kanban.getBoard");
			expect(source).toContain(
				"renderTicketSidebar: ({ ticket }) => <HelpdeskContact ticket={ticket} />",
			);
			expect(source).toContain("onAfterCreateTicket");
			expect(source).toContain("onAfterResolveTicket");
			expect(source).toContain("trusted.crm.logActivity");
			expect(source).toContain('access: "authorized"');
			expect(source).toContain('mode: "authenticated"');
			expect(source).toContain("enablePageTools: true");
			expect(source).toContain("escalateToTicket:");
			expect(source).toContain("operations.helpdesk.createTicket");
			if (notifications) {
				expect(source).toContain("hooks: feedbackNotificationHooks, kanban:");
				expect(source).toContain(
					"hooks: { ...helpdeskNotificationHooks, onAfterCreateTicket:",
				);
			}
		},
	);
	it.each([
		"feedback",
		"helpdesk",
		"comments",
		"kanban",
		"crm",
		"ai-chat",
	] as const)(
		"omits optional bridge imports when %s is installed alone",
		async (plugin) => {
			const plan = await buildScaffoldPlan({
				framework: "nextjs",
				adapter: "prisma",
				plugins: [plugin],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).not.toMatch(
				/FeedbackKanbanTask|HelpdeskContact|escalateToTicket|onAfterResolveTicket|feedback-post/,
			);
			for (const other of [
				"feedback",
				"helpdesk",
				"comments",
				"kanban",
				"crm",
				"ai-chat",
			].filter((other) => other !== plugin))
				expect(source).not.toContain(`@btst/plugin-${other}/`);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"installs Helpdesk independently with protected access guidance for %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["helpdesk"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-helpdesk/api");
			expect(source).toContain("@btst/plugin-helpdesk/client");
			expect(source).toContain("helpdesk: helpdeskBackendPlugin()");
			expect(source).toContain("serverAuth and helpdeskPermissions");
			expect(source).toContain(
				"Optional attachments require application-owned private storage",
			);
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/plugin-helpdesk": "1.0.1-beta.0",
			});
			expect(plan.cssImports).toContain("@btst/plugin-helpdesk/css");
			expect(
				plan.extraPackages.filter((name) => name.startsWith("@btst/plugin-")),
			).toEqual(["@btst/plugin-helpdesk"]);
			expect(PLUGIN_ROUTES.helpdesk).toEqual([
				"/pages/helpdesk",
				"/pages/helpdesk/:id",
				"/pages/helpdesk/inbox",
				"/pages/helpdesk/inbox/:id",
			]);
		},
	);

	it.each(
		(["nextjs", "react-router", "tanstack"] as const).flatMap((framework) =>
			(["prisma", "drizzle", "kysely"] as const).map((adapter) => ({
				framework,
				adapter,
			})),
		),
	)(
		"enables Helpdesk ticket transactions for $adapter in $framework",
		async ({ framework, adapter }) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter,
				plugins: ["helpdesk"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			expect(backend?.content).toContain("helpdesk: helpdeskBackendPlugin()");
			expect(
				backend?.content.includes("transaction: true"),
				"Helpdesk ticket writes require enabled adapter transactions",
			).toBe(true);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"rejects the transaction-disabled Helpdesk MongoDB scaffold in %s",
		async (framework) => {
			await expect(
				buildScaffoldPlan({
					framework,
					adapter: "mongodb",
					plugins: ["helpdesk"],
					alias: "@/",
					cssFile: "app/globals.css",
				}),
			).rejects.toThrow(
				"Helpdesk requires an adapter with isolated transaction support; mongodb is not supported by the generated configuration.",
			);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"gives every public provider its own Media dependencies in %s",
		async (framework) => {
			for (const media of [false, true]) {
				const plan = await buildScaffoldPlan({
					framework,
					adapter: "kysely",
					plugins: normalizePlugins([
						"form-builder",
						"ui-builder",
						"ecommerce",
						"ai-chat",
						...(media ? ["media" as const] : []),
					]),
					alias: "@/",
					cssFile: "src/app/globals.css",
				});
				const providers = plan.files.filter(
					(file) =>
						/form-demo|preview|public-chat/.test(file.path) &&
						file.content.includes("<StackProvider"),
				);
				expect(providers).toHaveLength(3);
				for (const { content } of providers) {
					if (media) {
						expect(content).toContain(
							'import { createMediaOverrides } from "@/components/media-overrides"',
						);
						expect(content).toContain("createMediaOverrides()");
						expect(content).toContain(
							'import { ProductImagesField } from "@btst/plugin-ecommerce/client/components"',
						);
						expect(content).toContain("<mediaOverrides.UploadBinding />");
					} else {
						expect(content).not.toContain("mediaOverrides");
						expect(content).not.toContain("ProductImagesField");
					}
				}
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds standalone Feedback with isolated transactions in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: ["feedback"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("feedback: feedbackBackendPlugin()");
			expect(source).toContain("feedback: feedbackClientPlugin()");
			expect(source).toContain("transaction: true");
			expect(source).not.toContain("@btst/plugin-blog");
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/plugin-feedback": "1.1.1-beta.0",
			});
			expect(plan.cssImports).toContain("@btst/plugin-feedback/css");
			for (const adapter of ["memory", "mongodb"] as const) {
				await expect(
					buildScaffoldPlan({
						framework,
						adapter,
						plugins: ["feedback"],
						alias: "@/",
						cssFile: "app/globals.css",
					}),
				).rejects.toThrow(
					"Feedback requires an adapter with isolated transaction support",
				);
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"wires Affiliate capture and paid conversions without replacing Analytics in %s",
		async (framework) => {
			const sources = ["ecommerce", "school", "calendar"] as const;
			for (const source of sources) {
				for (const analytics of [false, true]) {
					const plan = await buildScaffoldPlan({
						framework,
						adapter: "kysely",
						plugins: normalizePlugins([
							"affiliate",
							source,
							...(analytics ? ["analytics" as const] : []),
						]),
						alias: "@/",
						cssFile: "app/globals.css",
					});
					const stack = plan.files.find((file) =>
						/(?:^|\/)lib\/stack\.ts$/.test(file.path),
					)!.content;
					expect(stack).toContain(
						'import { createAffiliateConversionHooks } from "@btst/plugin-affiliate/api"',
					);
					expect(stack).toContain(
						"myStack.trusted.affiliate.createConversion(input)",
					);
					expect(stack).toContain(`affiliateHooks.${source}`);
					const method = {
						ecommerce: "onAfterOrderPaid",
						school: "onAfterEnroll",
						calendar: "onAfterConfirmBooking",
					}[source];
					if (analytics) {
						expect(stack).toContain(
							`await affiliateHooks.${source}.${method}(`,
						);
						expect(stack).toContain(
							`await analyticsHooks.${source}.${method}(`,
						);
						expect(stack).toContain(
							`...analyticsHooks.${source}, ...affiliateHooks.${source}`,
						);
					} else expect(stack).toContain(`hooks: affiliateHooks.${source}`);
					for (const other of sources.filter((key) => key !== source))
						expect(stack).not.toContain(`affiliateHooks.${other}`);
				}
				const alone = await buildScaffoldPlan({
					framework,
					adapter: "kysely",
					plugins: normalizePlugins([source]),
					alias: "@/",
					cssFile: "app/globals.css",
				});
				expect(alone.files.map((file) => file.content).join("\n")).not.toMatch(
					/affiliateHooks|createAffiliateConversionHooks|@btst\/plugin-affiliate/,
				);
			}
			const affiliateOnly = await buildScaffoldPlan({
				framework,
				adapter: "kysely",
				plugins: ["affiliate"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			expect(
				affiliateOnly.files.map((file) => file.content).join("\n"),
			).not.toMatch(/affiliateHooks|createAffiliateConversionHooks/);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"wires consent-gated Analytics bridges only for selected sources in %s",
		async (framework) => {
			const sources = [
				"feature-flags",
				"form-builder",
				"newsletter",
				"calendar",
				"ecommerce",
				"school",
			] as const;
			const keys = {
				"feature-flags": "featureFlags",
				"form-builder": "formBuilder",
				newsletter: "newsletter",
				calendar: "calendar",
				ecommerce: "ecommerce",
				school: "school",
			};
			for (const source of sources) {
				const input = {
					framework,
					adapter: "kysely" as const,
					alias: "@/" as const,
					cssFile: "app/globals.css",
				};
				const plan = await buildScaffoldPlan({
					...input,
					plugins: normalizePlugins([source, "analytics"]),
				});
				const stack = plan.files.find((file) =>
					/(?:^|\/)lib\/stack\.ts$/.test(file.path),
				)!.content;
				expect(stack).toContain(
					'import { createAnalyticsServerHooks } from "@btst/plugin-analytics/api"',
				);
				expect(stack).toContain(`hooks: analyticsHooks.${keys[source]}`);
				expect(stack).toContain("myStack.trusted.analytics.recordEvent(event)");
				expect(stack).toContain("session: () => null");
				for (const other of sources.filter((key) => key !== source))
					expect(stack).not.toContain(`analyticsHooks.${keys[other]}`);
				const standalone = await buildScaffoldPlan({
					...input,
					plugins: normalizePlugins([source]),
				});
				expect(
					standalone.files.map((file) => file.content).join("\n"),
				).not.toMatch(
					/createAnalyticsServerHooks|analyticsHooks|@btst\/plugin-analytics/,
				);
			}
			const analyticsOnly = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["analytics"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			expect(
				analyticsOnly.files.map((file) => file.content).join("\n"),
			).not.toMatch(/createAnalyticsServerHooks|analyticsHooks/);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"wires Media uploads and pickers only into selected consumers in %s",
		async (framework) => {
			for (const consumer of [
				"blog",
				"cms",
				"newsletter",
				"school",
				"kanban",
				"form-builder",
			] as const) {
				for (const media of [false, true]) {
					const plan = await buildScaffoldPlan({
						framework,
						adapter: "kysely",
						plugins: normalizePlugins([
							consumer,
							...(media ? ["media" as const] : []),
						]),
						alias: "@/",
						cssFile: "src/app/globals.css",
					});
					const helper = plan.files.find((file) =>
						file.path.endsWith("components/media-overrides.tsx"),
					);
					const source = plan.files.map((file) => file.content).join("\n");
					if (!media) {
						expect(helper).toBeUndefined();
						expect(source).not.toContain("@btst/plugin-media/");
						continue;
					}
					expect(helper?.content).toContain("useUploadAsset()");
					expect(helper?.content).toContain('data-testid="open-media-picker"');
					expect(source).toContain("createMediaOverrides()");
					for (const provider of plan.files.filter((file) =>
						file.content.includes("<StackProvider"),
					)) {
						expect(provider.content).toContain(
							"<mediaOverrides.UploadBinding />",
						);
					}
					expect(source).not.toMatch(
						/TODO: implement (blog|kanban)\.uploadImage/,
					);
					expect(source).toContain(
						["blog", "cms", "kanban"].includes(consumer)
							? "uploadImage: mediaOverrides.uploadFile"
							: "uploadFile: mediaOverrides.uploadFile",
					);
					expect(source).toContain(
						consumer === "form-builder"
							? "imagePicker: mediaOverrides.filePicker"
							: "imagePicker: mediaOverrides.imagePicker",
					);
				}
			}
		},
	);
	it("preserves product-image and source/comment overrides alongside Media", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "kysely",
			plugins: normalizePlugins([
				"ecommerce",
				"newsletter",
				"blog",
				"school",
				"comments",
				"media",
			]),
			alias: "@/",
			cssFile: "src/app/globals.css",
		});
		const layout = plan.files.find((file) =>
			file.path.endsWith("pages/client-layout.tsx"),
		)!.content;
		expect(layout.match(/cms: \{/g)).toHaveLength(1);
		expect(layout).toContain('"ecommerce-images": ProductImagesField');
		expect(layout).toContain("CampaignSource: BlogCampaignSource");
		expect(layout).toContain("lessonBottomSlot:");
	});
	it("returns URLs and failures from the scoped Media upload hook", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog", "media"],
			alias: "@/",
			cssFile: "src/app/globals.css",
		});
		const helper = plan.files.find((file) =>
			file.path.endsWith("media-overrides.tsx"),
		)!;
		const compiled = transpileModule(helper.content, {
			compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX },
		}).outputText;
		const calls: unknown[] = [];
		const failure = new Error("Upload rejected");
		let rejectUpload = false;
		const exports: Record<string, any> = {};
		const modules: Record<string, unknown> = {
			"react/jsx-runtime": { jsx: (_type: unknown, props: unknown) => props },
			react: { useLayoutEffect: (effect: () => void) => effect() },
			"@btst/plugin-media/client/hooks": {
				useUploadAsset: () => ({
					mutateAsync: async (input: unknown) => {
						calls.push(input);
						if (rejectUpload) throw failure;
						return { url: "https://cdn.example.test/image.png" };
					},
				}),
			},
			"@btst/plugin-media/client/components": {
				MediaPicker: "MediaPicker",
				ImageInputField: "ImageInputField",
			},
		};
		new Function("require", "exports", compiled)(
			(name: string) => modules[name],
			exports,
		);
		const file = new File(["image"], "image.png", { type: "image/png" });
		const overrides = exports.createMediaOverrides();
		overrides.UploadBinding();
		expect(await overrides.uploadFile(file)).toBe(
			"https://cdn.example.test/image.png",
		);
		expect(calls).toEqual([{ file }]);
		rejectUpload = true;
		await expect(overrides.uploadFile(file)).rejects.toBe(failure);
	});
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"keeps stable lesson identity and board navigation context in generated %s threads",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: normalizePlugins(["blog", "kanban", "school", "comments"]),
				alias: "~/",
				cssFile: "app/globals.css",
			});
			const integration = plan.files.find((file) =>
				file.path.endsWith("resource-comments.tsx"),
			)!;
			const compiled = transpileModule(integration.content, {
				compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX },
			}).outputText;
			let pathname = "/pages/learn/type-guards/lessons/lesson-1";
			const exports: Record<string, (props: any) => any> = {};
			const modules: Record<string, unknown> = {
				"react/jsx-runtime": { jsx: (_type: unknown, props: unknown) => props },
				"@btst/plugin-comments/client/components": {
					CommentThread: "CommentThread",
				},
				"next/navigation": { usePathname: () => pathname },
				"react-router": { useLocation: () => ({ pathname }) },
				"@tanstack/react-router": { useLocation: () => ({ pathname }) },
			};
			new Function("require", "exports", compiled)(
				(name: string) => modules[name],
				exports,
			);
			const lesson = { courseId: "course/1", id: "lesson/1" };
			expect(exports.SchoolLessonComments!({ lesson })).toEqual({
				resourceId: "course%2F1/lessons/lesson%2F1",
				resourceType: "school-lesson",
			});
			pathname = "/pages/learn/renamed-course/lessons/lesson-1/quiz";
			expect(exports.SchoolLessonComments!({ lesson }).resourceId).toBe(
				"course%2F1/lessons/lesson%2F1",
			);
			pathname = "/pages/kanban/board-1";
			expect(exports.KanbanTaskComments!({ task: { id: "task-1" } })).toEqual({
				resourceId: "board-1/task-1",
				resourceType: "kanban-task",
			});
			pathname = "/pages/kanban/board-2";
			expect(
				exports.KanbanTaskComments!({ task: { id: "task-1" } }).resourceId,
			).toBe("board-2/task-1");
			pathname = "/preview";
			expect(exports.SchoolLessonComments!({ lesson }).resourceId).toBe(
				"course%2F1/lessons/lesson%2F1",
			);
			expect(
				exports.KanbanTaskComments!({ task: { id: "task-1" } }),
			).toBeNull();
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"wires selected resource comment slots and navigation in %s",
		async (framework) => {
			for (const resource of ["blog", "kanban", "school"] as const) {
				const plan = await buildScaffoldPlan({
					framework,
					adapter: "memory",
					plugins: normalizePlugins([resource, "comments"]),
					alias: "@/",
					cssFile: "src/app/globals.css",
				});
				const source = plan.files.map((file) => file.content).join("\n");
				const slot = {
					blog: "postBottomSlot",
					kanban: "taskDetailBottomSlot",
					school: "lessonBottomSlot",
				}[resource];
				expect(source).toContain(slot);
				expect(source).toContain("resourceLinks:");
				if (resource === "school") {
					expect(source).toContain(
						'"school-lesson": (id) => `/pages/learn/~${id}`',
					);
				}
				expect(source).toContain(
					`resourceType="${resource === "blog" ? "blog-post" : resource === "kanban" ? "kanban-task" : "school-lesson"}"`,
				);
				for (const other of ["blog", "kanban", "school"].filter(
					(key) => key !== resource,
				)) {
					expect(source).not.toContain(`@btst/plugin-${other}/`);
				}
				for (const file of plan.files.filter((file) =>
					/(?:postBottomSlot|taskDetailBottomSlot|lessonBottomSlot):/.test(
						file.content,
					),
				)) {
					expect(file.content).toContain(
						resource === "blog"
							? "import { CommentThread }"
							: resource === "school"
								? "import { SchoolLessonComments }"
								: "import { KanbanTaskComments }",
					);
				}
				if (resource !== "blog") {
					const integration = plan.files.find((file) =>
						file.path.endsWith("components/resource-comments.tsx"),
					);
					expect(integration).toBeDefined();
					if (resource === "kanban") {
						expect(integration!.content).toContain(
							framework === "nextjs"
								? "usePathname()"
								: "useLocation().pathname",
						);
					} else {
						expect(integration!.content).not.toMatch(/usePathname|useLocation/);
					}
				}
			}
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"keeps Blog, Kanban, School and Comments standalone in %s",
		async (framework) => {
			for (const resource of [
				"blog",
				"kanban",
				"school",
				"comments",
			] as const) {
				const plan = await buildScaffoldPlan({
					framework,
					adapter: "memory",
					plugins: normalizePlugins([resource]),
					alias: "@/",
					cssFile: "app/globals.css",
				});
				const source = plan.files.map((file) => file.content).join("\n");
				expect(source).not.toMatch(
					/postBottomSlot|taskDetailBottomSlot|lessonBottomSlot|resourceLinks|CommentThread/,
				);
				expect(
					plan.files.some((file) =>
						file.path.endsWith("resource-comments.tsx"),
					),
				).toBe(false);
				if (resource !== "comments")
					expect(source).not.toContain("@btst/plugin-comments");
			}
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds the independent client-only Route Docs package in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["route-docs"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-route-docs/client");
			expect(source).not.toContain("@btst/stack/plugins/route-docs");
			expect(source).toContain("routeDocs: routeDocsClientPlugin()");
			expect(source).not.toContain("routeDocsBackendPlugin");
			expect(source).not.toContain("@btst/plugin-ai-chat");
			expect(plan.cssImports).toContain("@btst/plugin-route-docs/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-route-docs"]).toBe(
				"1.0.2-beta.0",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds the independent backend-only Open API package in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["open-api"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-open-api/api");
			expect(source).not.toContain("@btst/stack/plugins/open-api");
			expect(source).toContain("openApi: openApiBackendPlugin()");
			expect(plan.cssImports.some((path) => path.includes("open-api"))).toBe(
				false,
			);
			expect(plan.extraPackageVersions?.["@btst/plugin-open-api"]).toBe(
				"1.0.2-beta.0",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers Tables only on the backend and denies requests until configured in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["tables"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			expect(backend?.content).toContain("@btst/plugin-tables/api");
			expect(backend?.content).toContain("serverAuth with tablesPermissions");
			expect(backend?.content).toContain(
				"tables: tablesBackendPlugin({ access: () => false })",
			);
			expect(
				plan.files
					.filter((file) => file !== backend)
					.some((file) => file.content.includes("@btst/plugin-tables")),
			).toBe(false);
			expect(plan.cssImports).toEqual([]);
			expect(plan.extraPackageVersions?.["@btst/plugin-tables"]).toBe(
				"0.1.0-beta.0",
			);
			expect(PLUGIN_ROUTES.tables).toEqual([
				"/api/data/tables",
				"/api/data/tables/records",
				"/api/data/tables/query",
			]);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds Comments from its package without AI Chat in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["comments"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-comments/api");
			expect(source).toContain("@btst/plugin-comments/client");
			expect(source).not.toContain("@btst/stack/plugins/comments/");
			expect(source).not.toContain("@btst/plugin-ai-chat");
			expect(plan.cssImports).toContain("@btst/plugin-comments/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-comments"]).toBe(
				"1.1.2-beta.1",
			);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds Blog independently of Newsletter and AI Chat in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["blog"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-blog/api");
			expect(source).toContain("@btst/plugin-blog/client");
			expect(source).not.toContain("@btst/stack/plugins/blog/");
			expect(source).not.toContain("@btst/plugin-newsletter");
			expect(source).not.toContain("@btst/plugin-ai-chat");
			expect(source).not.toContain("/blog-integration");
			expect(plan.cssImports).toContain("@btst/plugin-blog/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-blog"]).toBe(
				"1.1.3-beta.0",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds UI Builder with its CMS package and no AI Chat requirement in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: normalizePlugins(["ui-builder"]),
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-ui-builder");
			expect(source).toContain("@btst/plugin-cms/api");
			expect(source).not.toContain("@btst/stack/plugins/ui-builder");
			expect(source).not.toContain("@btst/plugin-ai-chat");
			expect(plan.cssImports).toContain("@btst/plugin-ui-builder/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-ui-builder"]).toBe(
				"1.1.1-beta.0",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds Form Builder using its independent package in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: ["form-builder"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-form-builder/api");
			expect(source).toContain("@btst/plugin-form-builder/client");
			expect(source).not.toContain("@btst/stack/plugins/form-builder/");
			expect(plan.cssImports).toContain("@btst/plugin-form-builder/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-form-builder"]).toBe(
				"1.2.1-beta.1",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds Kanban using its independent package in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["kanban"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const generated = plan.files.map((file) => file.content).join("\n");
			expect(generated).toContain("@btst/plugin-kanban/api");
			expect(generated).toContain("@btst/plugin-kanban/client");
			expect(generated).not.toContain("@btst/stack/plugins/kanban/");
			expect(plan.cssImports).toContain("@btst/plugin-kanban/css");
			expect(plan.extraPackages).toContain("@btst/plugin-kanban");
			expect(plan.extraPackageVersions?.["@btst/plugin-kanban"]).toBe(
				"1.1.1-beta.0",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds CMS using its independently installed package in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["cms"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-cms/api");
			expect(source).toContain("@btst/plugin-cms/client");
			expect(source).not.toContain("@btst/stack/plugins/cms/");
			expect(plan.cssImports).toContain("@btst/plugin-cms/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-cms"]).toBe(
				"1.3.1-beta.1",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"scaffolds AI Chat using its independent package in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["ai-chat"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const generated = plan.files.map((file) => file.content).join("\n");
			expect(generated).toContain("@btst/plugin-ai-chat/api");
			expect(generated).toContain("@btst/plugin-ai-chat/client");
			expect(generated).not.toContain("@btst/stack/plugins/ai-chat/");
			expect(plan.cssImports).toContain("@btst/plugin-ai-chat/css");
			expect(plan.extraPackages).toContain("@btst/plugin-ai-chat");
			expect(plan.extraPackageVersions?.["@btst/plugin-ai-chat"]).toBe(
				"1.1.1-beta.0",
			);
		},
	);
	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"opts into Blog–Newsletter presentation only when both are selected in %s",
		async (framework) => {
			for (const plugins of [
				["blog"],
				["newsletter"],
				["blog", "newsletter"],
			] as const) {
				const plan = await buildScaffoldPlan({
					framework,
					adapter: "memory",
					plugins: [...plugins],
					alias: "@/",
					cssFile: "app/globals.css",
				});
				const source = plan.files.map((file) => file.content).join("\n");
				if (plugins.length === 2) {
					expect(source).toContain(
						"@btst/plugin-newsletter/client/blog-integration",
					);
					expect(source).toContain("editPostAction: NewsletterAction");
					expect(source).toContain("CampaignSource: BlogCampaignSource");
				} else {
					expect(source).not.toContain("/blog-integration");
				}
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"imports Blog–Newsletter presentation in every generated %s provider",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: [
					"blog",
					"newsletter",
					"ai-chat",
					"form-builder",
					"ui-builder",
				],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const providers = plan.files.filter((file) =>
				file.content.includes("editPostAction: NewsletterAction"),
			);
			expect(providers.length).toBe(4);
			for (const provider of providers) {
				expect(provider.content).toContain(
					'import { NewsletterAction, BlogCampaignSource } from "@btst/plugin-newsletter/client/blog-integration"',
				);
			}
		},
	);

	it.each(["memory", "mongodb"] as const)(
		"rejects Affiliate scaffolds without isolated transactions (%s)",
		async (adapter) => {
			await expect(
				buildScaffoldPlan({
					framework: "nextjs",
					adapter,
					plugins: ["affiliate"],
					alias: "@/",
					cssFile: "app/globals.css",
				}),
			).rejects.toThrow(
				"Affiliate requires an adapter with isolated transaction support",
			);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers Affiliate with shared runtime and CSS in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: ["affiliate"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain("affiliate: affiliateBackendPlugin()");
			expect(backend?.content).toContain("@btst/plugin-affiliate/api");
			expect(client?.content).toContain("@btst/plugin-affiliate/client");
			expect(plan.extraPackageVersions?.["@btst/plugin-affiliate"]).toBe(
				"1.1.2-beta.0",
			);
			expect(backend?.content).toContain("affiliatePermissions");
			expect(backend?.content).toContain("transaction: true");
			expect(client?.content).toContain("affiliate: affiliateClientPlugin()");
			expect(client?.content).toContain("affiliate: crossOriginApiEndpoint");
			expect(plan.cssImports).toContain("@btst/plugin-affiliate/css");
			expect(PLUGIN_ROUTES.affiliate).toContain("/pages/affiliate/portal");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers CRM with Kanban and shared runtime in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: normalizePlugins(["crm"]),
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain("crm: crmBackendPlugin()");
			expect(backend?.content).toContain("kanban: kanbanBackendPlugin(");
			expect(backend?.content).toContain("crmPermissions");
			expect(client?.content).toContain("crm: crmClientPlugin()");
			expect(client?.content).toContain("crm: crossOriginApiEndpoint");
			expect(backend?.content).toContain("@btst/plugin-crm/api");
			expect(client?.content).toContain("@btst/plugin-crm/client");
			expect(plan.cssImports).toContain("@btst/plugin-crm/css");
			expect(plan.cssImports).toContain("@btst/plugin-kanban/css");
			expect(plan.extraPackages).toContain("@btst/plugin-crm");
			expect(plan.extraPackageVersions?.["@btst/plugin-crm"]).toBe(
				"1.1.1-beta.0",
			);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"imports the product image field in each generated consumer in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: normalizePlugins([
					"ecommerce",
					"ai-chat",
					"ui-builder",
					"form-builder",
				]),
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const consumers = plan.files.filter((file) =>
				file.content.includes("ecommerce-images"),
			);
			expect(consumers.length).toBeGreaterThan(0);
			for (const file of consumers) {
				expect(file.content, file.path).toContain(
					'import { ProductImagesField } from "@btst/plugin-ecommerce/client/components"',
				);
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers E-commerce with CMS, a fail-closed adapter, and shared runtime in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: normalizePlugins(["ecommerce"]),
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain("PRODUCT_CONTENT_TYPE");
			const layout = plan.files.find((file) =>
				file.content.includes("ecommerce-images"),
			);
			expect(layout?.content).toContain("ProductImagesField");
			expect(backend?.content).toContain(
				"Configure an e-commerce payment adapter",
			);
			expect(backend?.content).toContain("ecommercePermissions");
			expect(client?.content).toContain("ecommerce: ecommerceClientPlugin()");
			expect(client?.content).toContain("ecommerce: crossOriginApiEndpoint");
			expect(plan.cssImports).toContain("@btst/plugin-ecommerce/css");
			expect(backend?.content).toContain('from "@btst/plugin-ecommerce/api"');
			expect(client?.content).toContain('from "@btst/plugin-ecommerce/client"');
			expect(backend?.content).toContain('from "@btst/plugin-cms/api"');
			expect(backend?.content).not.toContain("mediaBackendPlugin");
			expect(client?.content).not.toContain("mediaClientPlugin");
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/plugin-ecommerce": "1.2.1-beta.0",
				"@btst/plugin-media": "1.1.1-beta.1",
			});
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers Feature Flags with shared runtime and CSS in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["feature-flags"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain(
				"featureFlags: featureFlagsBackendPlugin()",
			);
			expect(backend?.content).toContain("featureFlagsPermissions");
			expect(client?.content).toContain(
				"featureFlags: featureFlagsClientPlugin()",
			);
			expect(client?.content).toContain("featureFlags: crossOriginApiEndpoint");
			expect(plan.cssImports).toContain("@btst/plugin-feature-flags/css");
			expect(backend?.content).toContain(
				'from "@btst/plugin-feature-flags/api"',
			);
			expect(client?.content).toContain(
				'from "@btst/plugin-feature-flags/client"',
			);
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/plugin-feature-flags": "1.2.1-beta.0",
			});
			expect(PLUGIN_ROUTES["feature-flags"]).toEqual([
				"/pages/feature-flags",
				"/pages/feature-flags/new",
			]);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers Analytics with retention, shared runtime, and CSS in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["analytics"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain(
				"analytics: analyticsBackendPlugin({ sessionSecret: process.env.ANALYTICS_SESSION_SECRET })",
			);
			expect(backend?.content).toContain("analyticsPermissions");
			expect(client?.content).toContain("analytics: analyticsClientPlugin()");
			expect(client?.content).toContain("analytics: crossOriginApiEndpoint");
			expect(backend?.content).toContain("@btst/plugin-analytics/api");
			expect(client?.content).toContain("@btst/plugin-analytics/client");
			expect(plan.cssImports).toContain("@btst/plugin-analytics/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-analytics"]).toBe(
				"1.3.1-beta.1",
			);
			expect(PLUGIN_ROUTES.analytics).toEqual(["/pages/analytics"]);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers School with its CMS content type in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: normalizePlugins(["school"]),
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain("SCHOOL_COURSE_CONTENT_TYPE");
			expect(backend?.content).toContain("school: schoolBackendPlugin()");
			expect(backend?.content).toContain("schoolPermissions");
			expect(client?.content).toContain("school: schoolClientPlugin()");
			expect(backend?.content).toContain("@btst/plugin-school/api");
			expect(client?.content).toContain("@btst/plugin-school/client");
			expect(plan.cssImports).toContain("@btst/plugin-school/css");
			expect(plan.extraPackages).toContain("@btst/plugin-school");
			expect(plan.extraPackageVersions?.["@btst/plugin-school"]).toBe(
				"2.1.2-beta.0",
			);
			expect(plan.extraPackageVersions?.["@btst/plugin-cms"]).toBe(
				"1.3.1-beta.1",
			);
			expect(backend?.content).toContain("@btst/plugin-cms/api");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers Newsletter with an explicit non-sending adapter in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["newsletter"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain(
				"newsletter: newsletterBackendPlugin({ emailAdapter:",
			);
			expect(backend?.content).toContain(
				"Configure a newsletter email adapter before sending",
			);
			expect(backend?.content).toContain("/api/data/newsletter");
			expect(client?.content).toContain("newsletter: newsletterClientPlugin()");
			expect(backend?.content).toContain('from "@btst/plugin-newsletter/api"');
			expect(client?.content).toContain(
				'from "@btst/plugin-newsletter/client"',
			);
			expect(plan.cssImports).toContain("@btst/plugin-newsletter/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-newsletter"]).toBe(
				"1.2.1-beta.1",
			);
			expect(plan.extraPackages).not.toContain("@btst/plugin-blog");
			expect(plan.extraPackages).not.toContain("@btst/plugin-ai-chat");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"registers the Job Board with its CMS content type in %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: normalizePlugins(["job-board"]),
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const backend = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			expect(backend?.content).toContain("JOB_BOARD_CONTENT_TYPE");
			expect(backend?.content).toContain("jobBoard: jobBoardBackendPlugin()");
			expect(backend?.content).not.toContain("formBuilderBackendPlugin");
			expect(client?.content).toContain("jobBoard: jobBoardClientPlugin()");
			expect(plan.cssImports).toContain("@btst/plugin-job-board/css");
			expect(backend?.content).toContain("@btst/plugin-job-board/api");
			expect(backend?.content).toContain('from "@btst/plugin-job-board"');
			expect(client?.content).toContain("@btst/plugin-job-board/client");
			expect(client?.content).not.toContain("formBuilderClientPlugin");
			expect(plan.extraPackageVersions?.["@btst/plugin-job-board"]).toBe(
				"1.1.1-beta.0",
			);
			expect(plan.extraPackageVersions?.["@btst/plugin-form-builder"]).toBe(
				"1.2.1-beta.1",
			);
			if (framework === "nextjs") {
				const detail = plan.files.find(
					(file) => file.path === "app/(static)/pages/ssg-jobs/[slug]/page.tsx",
				);
				expect(detail?.content).toContain(
					"myStack.trusted.jobBoard.getAllJobs({})",
				);
				expect(detail?.content).toContain(
					'prefetchForRoute("detail", queryClient, { slug })',
				);
				expect(detail?.content).toContain("export const revalidate = 60");
			}
		},
	);

	it.each(["memory", "mongodb"] as const)(
		"rejects Form Builder with the unsupported %s generated adapter configuration",
		async (adapter) => {
			await expect(
				buildScaffoldPlan({
					framework: "nextjs",
					adapter,
					plugins: ["form-builder"],
					alias: "@/",
					cssFile: "app/globals.css",
				}),
			).rejects.toThrow(
				"requires an adapter with isolated transaction support",
			);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"enables isolated transactions for Blog alone with supported adapters in %s",
		async (framework) => {
			for (const adapter of ["prisma", "drizzle", "kysely"] as const) {
				const plan = await buildScaffoldPlan({
					framework,
					adapter,
					plugins: ["blog"],
					alias: "@/",
					cssFile: "app/globals.css",
				});
				const stackFile = plan.files.find((file) =>
					file.path.endsWith("lib/stack.ts"),
				);
				expect(stackFile?.content).toContain("blog: blogBackendPlugin()");
				expect(stackFile?.content).toContain("transaction: true");
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"rejects Blog with the unsupported MongoDB generated configuration in %s",
		async (framework) => {
			await expect(
				buildScaffoldPlan({
					framework,
					adapter: "mongodb",
					plugins: ["blog"],
					alias: "@/",
					cssFile: "app/globals.css",
				}),
			).rejects.toThrow(
				"Blog requires an adapter with isolated transaction support; mongodb is not supported by the generated configuration.",
			);
		},
	);

	it.each(["prisma", "drizzle", "kysely"] as const)(
		"enables isolated transactions for Form Builder in the %s scaffold",
		async (adapter) => {
			const plan = await buildScaffoldPlan({
				framework: "nextjs",
				adapter,
				plugins: ["form-builder"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
			expect(stackFile?.content).toContain("transaction: true");
			expect(stackFile?.content).toContain(")({}),");
			if (adapter === "drizzle") {
				expect(stackFile?.content).toContain("BTST_DRIZZLE_PROVIDER");
				expect(stackFile?.content).toContain("provider: drizzleProvider");
				expect(stackFile?.content).not.toContain('provider: "pg"');
			}
			if (adapter === "kysely") {
				expect(stackFile?.content).not.toContain('type: "postgres"');
			}
		},
	);

	it.each(["prisma", "drizzle", "kysely"] as const)(
		"enables isolated transactions for Media in the %s scaffold",
		async (adapter) => {
			const plan = await buildScaffoldPlan({
				framework: "nextjs",
				adapter,
				plugins: ["media"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
			expect(stackFile?.content).toContain("transaction: true");
		},
	);

	it.each(["prisma", "drizzle", "kysely"] as const)(
		"enables isolated transactions for AI Chat in the %s scaffold",
		async (adapter) => {
			const plan = await buildScaffoldPlan({
				framework: "nextjs",
				adapter,
				plugins: ["ai-chat"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
			expect(stackFile?.content).toContain("transaction: true");
		},
	);

	it.each(["prisma", "drizzle", "kysely"] as const)(
		"enables isolated transactions for Kanban in the %s scaffold",
		async (adapter) => {
			const plan = await buildScaffoldPlan({
				framework: "nextjs",
				adapter,
				plugins: ["kanban"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
			expect(stackFile?.content).toContain("transaction: true");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"installs the independent Calendar package for %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["calendar"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const source = plan.files.map((file) => file.content).join("\n");
			expect(source).toContain("@btst/plugin-calendar/api");
			expect(source).toContain("@btst/plugin-calendar/client");
			expect(source).not.toContain("@btst/stack/plugins/calendar");
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/plugin-calendar": "1.3.1-beta.0",
			});
			expect(plan.cssImports).toContain("@btst/plugin-calendar/css");
		},
	);

	it.each(["prisma", "drizzle", "kysely"] as const)(
		"enables isolated transactions for Calendar alone in the %s scaffold",
		async (adapter) => {
			const plan = await buildScaffoldPlan({
				framework: "nextjs",
				adapter,
				plugins: ["calendar"],
				alias: "@/",
				cssFile: "app/globals.css",
			});
			const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
			expect(stackFile?.content).toContain("calendar: calendarBackendPlugin()");
			expect(stackFile?.content).toContain("transaction: true");
		},
	);

	it("rejects Media with the unsupported MongoDB generated configuration", async () => {
		await expect(
			buildScaffoldPlan({
				framework: "nextjs",
				adapter: "mongodb",
				plugins: ["media"],
				alias: "@/",
				cssFile: "app/globals.css",
			}),
		).rejects.toThrow(
			"Media requires an adapter with isolated transaction support",
		);
	});

	it("keeps the serialized memory adapter available for Media scaffolds", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["media"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
		expect(stackFile?.content).toContain("createMemoryAdapter");
		expect(stackFile?.content).not.toContain("transaction: true");
	});

	it("emits the required configurable provider and transactions for Blog with Drizzle", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "drizzle",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const stackFile = plan.files.find((file) => file.path === "lib/stack.ts");
		expect(stackFile?.content).toContain("BTST_DRIZZLE_PROVIDER");
		expect(stackFile?.content).toContain("provider: drizzleProvider");
		expect(stackFile?.content).toContain("transaction: true");
	});

	it("builds expected files for nextjs", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const paths = plan.files.map((file) => file.path);
		// Core BTST files are always present
		expect(paths).toEqual(
			expect.arrayContaining([
				"lib/stack.ts",
				"lib/stack-client.tsx",
				"lib/query-client.ts",
				"app/api/data/[[...all]]/route.ts",
				"app/(request)/pages/[[...all]]/page.tsx",
				"app/(request)/pages/layout.tsx",
				"app/(static)/pages/layout.tsx",
			]),
		);
		// Navbar + mode-toggle generated for all frameworks
		expect(paths).toContain("components/navbar.tsx");
		expect(paths).toContain("components/mode-toggle.tsx");
		// Blog triggers sitemap + SSG pages
		expect(paths).toContain("app/sitemap.ts");
		expect(paths).toContain("app/(static)/pages/ssg-blog/page.tsx");
		expect(paths).toContain("app/(static)/pages/ssg-blog/[slug]/page.tsx");

		const stackFile = plan.files.find((f) => f.path === "lib/stack.ts");
		expect(stackFile?.content).toContain("blogBackendPlugin()");
		expect(stackFile?.content).toContain(
			"type AppStack = ReturnType<typeof createAppStack>",
		);
		expect(stackFile?.content).toContain(
			'import { createBackendStack } from "@btst/stack/api"',
		);
		expect(stackFile?.content).not.toContain(
			'import { stack } from "@btst/stack"',
		);
		expect(stackFile?.content).not.toContain(
			"__btst_stack__?: ReturnType<typeof stack>",
		);
		const stackClientFile = plan.files.find(
			(f) => f.path === "lib/stack-client.tsx",
		);
		expect(stackClientFile?.content).toContain("blogClientPlugin");
		expect(stackClientFile?.content).toContain("createClientStack({");
		expect(stackClientFile?.content).not.toContain("createStackClient");
		expect(stackClientFile?.content).toContain("options?: StackClientOptions");
		expect(stackClientFile?.content).not.toContain("getStackClientForRequest");
		expect(stackClientFile?.content).toContain(
			'site: { baseURL: siteOrigin, basePath: "/pages" }',
		);
		expect(stackClientFile?.content).toContain("blog: blogClientPlugin(),");
		expect(stackClientFile?.content).not.toContain("apiBaseURL:");
		const stackClientServerFile = plan.files.find(
			(f) => f.path === "lib/stack-client.server.ts",
		);
		expect(stackClientServerFile?.content).toContain(
			"resolveTrustedClientOrigins",
		);
		expect(stackClientServerFile?.content).toContain(
			"export function getStackClientForRequest(",
		);
		expect(stackClientServerFile?.content).toContain(
			"BTST_REQUEST_HEADERS_SERVER_MARKER",
		);
		expect(stackClientServerFile?.content).not.toContain("VERCEL_URL");
		expect(stackClientFile?.content).not.toContain("VERCEL_URL");
		expect(stackClientServerFile?.content).toContain(
			"process.env.NEXT_PUBLIC_BASE_URL",
		);
		expect(stackClientFile?.content).toContain(
			"process.env.NEXT_PUBLIC_BASE_URL",
		);
		const pagesLayoutFile = plan.files.find(
			(f) => f.path === "app/(request)/pages/layout.tsx",
		);
		const pagesClientLayoutFile = plan.files.find(
			(f) => f.path === "app/pages/client-layout.tsx",
		);
		expect(pagesLayoutFile?.content).toContain('from "next/headers"');
		expect(pagesLayoutFile?.content).toContain(
			"getServerClientOriginsFromHeaders(await headers())",
		);
		expect(pagesLayoutFile?.content).not.toContain("force-dynamic");
		expect(pagesClientLayoutFile?.content).toContain(
			'import { StackProvider, useIdentity, type StackIdentity } from "@btst/stack/context"',
		);
		expect(pagesClientLayoutFile?.content).toContain(
			'import { nextRouter } from "@btst/stack/next"',
		);
		expect(pagesClientLayoutFile?.content).toContain("router={nextRouter()}");
		expect(pagesClientLayoutFile?.content).toContain("stack={browserStack}");
		expect(pagesClientLayoutFile?.content).not.toContain("navigate: (path");
		expect(pagesClientLayoutFile?.content).not.toContain("Link: (");
		expect(pagesClientLayoutFile?.content).not.toContain("apiBaseURL:");
		expect(pagesClientLayoutFile?.content).not.toContain("apiBasePath:");
		expect(pagesClientLayoutFile?.content).not.toContain("as never");
		expect(plan.pagesLayoutPath).toBe("app/(request)/pages/layout.tsx");
		const pagesRouteFile = plan.files.find(
			(f) => f.path === "app/(request)/pages/[[...all]]/page.tsx",
		);
		expect(pagesRouteFile?.content).toContain("getStackClientForRequest");
		expect(pagesRouteFile?.content).toContain("new Headers(await headers())");
	});

	it("resolves src-prefixed Next.js pages layout path", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "src/app/globals.css",
		});

		expect(plan.pagesLayoutPath).toBe("src/app/(request)/pages/layout.tsx");
	});

	it("hydrates a non-3000 Next.js request origin without binding SSG to headers", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const requestLayout = plan.files.find(
			(file) => file.path === "app/(request)/pages/layout.tsx",
		);
		const requestPage = plan.files.find(
			(file) => file.path === "app/(request)/pages/[[...all]]/page.tsx",
		);
		const staticLayout = plan.files.find(
			(file) => file.path === "app/(static)/pages/layout.tsx",
		);

		expect(requestLayout?.content).toContain(
			"getServerClientOriginsFromHeaders(await headers())",
		);
		expect(requestPage?.content).toContain("new Headers(await headers())");
		expect(staticLayout?.content).toContain("getServerClientOrigins()");
		expect(staticLayout?.content).not.toContain('from "next/headers"');
		expect(plan.files.map((file) => file.path)).toContain(
			"app/(static)/pages/ssg-blog/page.tsx",
		);
	});

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"emits the provider shell without client plugin entries (%s)",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: [],
				alias: "@/",
				cssFile:
					framework === "nextjs" ? "app/globals.css" : "src/styles/app.css",
			});

			const stackClientFile = plan.files.find((file) =>
				file.path.endsWith("stack-client.tsx"),
			);
			expect(stackClientFile?.content).toBeDefined();
			expect(stackClientFile?.content).not.toContain("const getBaseURL()");
			expect(stackClientFile?.content).not.toContain("const getBaseURL =");
			expect(stackClientFile?.content).not.toContain(
				'const baseURL = "http://localhost:3000"',
			);
			expect(stackClientFile?.content).not.toContain(
				"getCrossOriginApiEndpoint",
			);
			const layoutSuffix =
				framework === "nextjs"
					? "app/(request)/pages/layout.tsx"
					: framework === "react-router"
						? "routes/pages/_layout.tsx"
						: "routes/pages/route.tsx";
			const pagesLayoutFile = plan.files.find((file) =>
				framework === "nextjs"
					? file.path.endsWith("app/pages/client-layout.tsx")
					: file.path.endsWith(layoutSuffix),
			);
			expect(pagesLayoutFile?.content).toBeDefined();
			expect(pagesLayoutFile?.content).toContain("StackProvider");
			expect(pagesLayoutFile?.content).toContain("stack={browserStack}");
			expect(pagesLayoutFile?.content).not.toContain(
				"getStackClientForRequest",
			);
			const routerFactory =
				framework === "nextjs"
					? "nextRouter()"
					: framework === "react-router"
						? "reactRouter()"
						: "tanstackRouter()";
			expect(pagesLayoutFile?.content).toContain(`router={${routerFactory}}`);
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"emits canonical shared runtime for mixed canonical plugins (%s)",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["blog", "comments"],
				alias: "@/",
				cssFile:
					framework === "nextjs" ? "app/globals.css" : "src/styles/app.css",
			});

			const stackClientFile = plan.files.find((file) =>
				file.path.endsWith("stack-client.tsx"),
			);
			expect(stackClientFile?.content).toBeDefined();
			expect(stackClientFile?.content).toContain(
				"const siteOrigin = getSiteOrigin(options?.siteOrigin)",
			);
			expect(stackClientFile?.content).toContain(
				'if (typeof window !== "undefined")',
			);
			expect(stackClientFile?.content).toContain(
				'site: { baseURL: siteOrigin, basePath: "/pages" }',
			);
			expect(stackClientFile?.content).toContain("queryClient,");
			expect(stackClientFile?.content).toContain("blog: blogClientPlugin(),");
			expect(stackClientFile?.content).toContain(
				"comments: commentsClientPlugin(),",
			);
			expect(stackClientFile?.content).toContain(
				"const crossOriginApiEndpoint = getCrossOriginApiEndpoint(",
			);
			expect(stackClientFile?.content).toContain(
				"blog: crossOriginApiEndpoint,",
			);
			expect(stackClientFile?.content).toContain(
				"comments: crossOriginApiEndpoint,",
			);
			expect(stackClientFile?.content).toContain('credentials: "include"');
			expect(stackClientFile?.content).not.toContain("apiBaseURL:");

			const pagesLayoutFile = plan.files.find((file) =>
				file.content.includes("<StackProvider"),
			);
			expect(pagesLayoutFile?.content).not.toContain("as never");
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"keeps request headers in request-scoped route stacks for %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["blog"],
				alias: "@/",
				cssFile:
					framework === "nextjs" ? "app/globals.css" : "src/styles/app.css",
			});
			const pageRoute = plan.files.find(
				(file) =>
					file.path.endsWith("app/(request)/pages/[[...all]]/page.tsx") ||
					file.path.endsWith("routes/pages/$.tsx"),
			);
			const layout = plan.files.find((file) =>
				file.content.includes("<StackProvider"),
			);
			const requestStack = plan.files.find((file) =>
				file.path.endsWith("stack-client.server.ts"),
			);

			expect(pageRoute?.content).toContain("getStackClientForRequest");
			expect(pageRoute?.content).toContain("headers:");
			expect(pageRoute?.content).toContain("stack-client.server");
			expect(requestStack?.content).toContain("resolveTrustedClientOrigins");
			expect(requestStack?.content).toContain(
				"configuredApiOrigin: configuredApiOrigin()",
			);
			expect(requestStack?.content).toContain(
				'isProduction: process.env.NODE_ENV === "production"',
			);
			expect(requestStack?.content).not.toContain(
				"baseURL: new URL(request.url).origin",
			);
			if (framework === "nextjs") {
				expect(layout?.content).toContain(
					"getStackClient(queryClient, clientOrigins)",
				);
			} else {
				expect(layout?.content).toContain("apiOrigin");
				expect(layout?.content).toContain("siteOrigin");
				expect(layout?.content).toContain(
					"getStackClient(queryClient, { apiOrigin, siteOrigin })",
				);
			}
			expect(layout?.content).not.toContain("getStackClientForRequest");
			expect(layout?.content).not.toContain("request.headers");

			if (framework === "nextjs") {
				expect(pageRoute?.content).toContain('from "next/headers"');
				expect(pageRoute?.content).toContain("new Headers(await headers())");
			} else if (framework === "react-router") {
				expect(pageRoute?.content).toContain("page.createLoader");
				expect(pageRoute?.content).toContain("request.headers");
				expect(pageRoute?.content).toContain("new URL(request.url).origin");
			} else {
				expect(pageRoute?.content).toContain("createIsomorphicFn");
				expect(pageRoute?.content).toContain("createServerOnlyFn");
				expect(pageRoute?.content).toContain(
					"getRequestStackClient(queryClient, requestContext)",
				);
				expect(pageRoute?.content).toContain("getRequest()");
				expect(pageRoute?.content).toContain(
					"getStackClient(queryClient, await getTrustedClientOrigins())",
				);
			}
		},
	);

	it("preserves backend-only and client-only plugin registrations", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["open-api", "route-docs"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const backend = plan.files.find((file) => file.path === "lib/stack.ts");
		const client = plan.files.find(
			(file) => file.path === "lib/stack-client.tsx",
		);

		expect(backend?.content).toContain("openApi: openApiBackendPlugin()");
		expect(backend?.content).not.toContain("routeDocs:");
		expect(client?.content).toContain("routeDocs: routeDocsClientPlugin()");
		expect(client?.content).not.toContain("openApi:");
	});

	it("inherits managed API credentials only through the owning CMS runtime", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms", "ui-builder", "route-docs"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const stackClientFile = plan.files.find(
			(file) => file.path === "lib/stack-client.tsx",
		);

		expect(stackClientFile?.content).toContain("cms: crossOriginApiEndpoint,");
		expect(stackClientFile?.content).not.toContain(
			"uiBuilder: crossOriginApiEndpoint,",
		);
		expect(stackClientFile?.content).not.toContain(
			"routeDocs: crossOriginApiEndpoint,",
		);
	});

	it("keeps generated static work on explicit trusted and raw surfaces", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "prisma",
			plugins: ["blog", "cms", "form-builder", "kanban"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const staticPages = plan.files.filter((file) =>
			file.path.includes("/ssg-"),
		);
		const staticSource = staticPages.map((file) => file.content).join("\n");

		expect(staticPages.length).toBeGreaterThan(0);
		expect(staticSource).toContain("myStack.trusted.blog.listPosts");
		expect(staticSource).not.toContain("myStack.trusted.cms.listContentTypes");
		expect(staticSource).toContain("myStack.raw.blog.prefetchForRoute");
		expect(staticSource).not.toContain("myStack.raw.cms.prefetchForRoute");
		expect(staticSource).not.toContain(
			"myStack.raw.formBuilder.prefetchForRoute",
		);
		expect(staticSource).not.toContain("myStack.raw.kanban.prefetchForRoute");
		expect(staticSource).not.toContain("myStack.api.");
	});

	it("ships a compile fixture that uses only public extension definitions", async () => {
		const source = await readFile(
			new URL(
				"../../../scripts/fixtures/third-party-plugin.tsx",
				import.meta.url,
			),
			"utf8",
		);

		expect(source).toContain('from "@btst/stack/plugins/api"');
		expect(source).toContain('from "@btst/stack/plugins/client"');
		expect(source).toContain("function thirdPartyProbeBackendPlugin()");
		expect(source).toContain("function thirdPartyProbeClientPlugin()");
		expect(source).toContain("defineBackendPlugin({");
		expect(source).toContain("defineClientPlugin<ThirdPartyProbeOverrides>()");
		expect(source).toContain("thirdPartyProbe: thirdPartyProbeBackendPlugin()");
		expect(source).toContain("thirdPartyProbe: thirdPartyProbeClientPlugin()");
		expect(source).toContain("createBackendStack({");
		expect(source).toContain("createClientStack({");
		expect(source).toContain(
			'overrides={{ thirdPartyProbe: { label: "Third-party probe" } }}',
		);
		expect(source).not.toContain("/src/");
		expect(source).not.toContain("StackProvider<");
	});

	it("runs the three-framework Better Auth UI packed fixtures in CI", async () => {
		const workflow = await readFile(
			new URL("../../../../../.github/workflows/init.yml", import.meta.url),
			"utf8",
		);

		expect(workflow).toContain("better-auth-ui-fixtures:");
		expect(workflow).toContain(
			"pnpm --filter @btst/codegen test:better-auth-ui-fixtures",
		);
	});

	it("does not register ui-builder as a backend plugin entry", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ui-builder"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		expect(stackFile?.content).not.toContain("uiBuilder:");
		expect(stackFile?.content).not.toContain("UI_BUILDER_CONTENT_TYPE");
	});

	it("wires ui-builder correctly when cms is auto-injected (as init.ts does)", async () => {
		// The CLI normalises ["ui-builder"] → ["cms", "ui-builder"] before calling
		// buildScaffoldPlan, so cms is always present when ui-builder is selected.
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms", "ui-builder"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		const stackClientFile = plan.files.find((file) =>
			file.path.endsWith("stack-client.tsx"),
		);

		// cms backend must be registered with article type and UI_BUILDER_CONTENT_TYPE
		expect(stackFile?.content).toContain("cms: cmsBackendPlugin({");
		expect(stackFile?.content).toContain('slug: "article"');
		expect(stackFile?.content).toContain("UI_BUILDER_CONTENT_TYPE");
		// ui-builder client plugin must be registered
		expect(stackClientFile?.content).toContain(
			"uiBuilder: uiBuilderClientPlugin(),",
		);
		// cms client plugin must also be registered
		expect(stackClientFile?.content).toContain("cms: cmsClientPlugin(),");
		expect(stackClientFile?.content).not.toContain("apiBaseURL:");
	});

	it("wires ui-builder content type into cms backend config", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms", "ui-builder"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		expect(stackFile?.content).toContain("cms: cmsBackendPlugin({");
		expect(stackFile?.content).toContain('slug: "article"');
		expect(stackFile?.content).toContain("UI_BUILDER_CONTENT_TYPE");
	});

	it("uses camelCase config keys for client plugins", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "prisma",
			plugins: [
				"ai-chat",
				"cms",
				"comments",
				"ui-builder",
				"form-builder",
				"kanban",
			],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackClientFile = plan.files.find((file) =>
			file.path.endsWith("stack-client.tsx"),
		);
		expect(stackClientFile?.content).toContain(
			'aiChat: aiChatClientPlugin({ mode: "public" }),',
		);
		expect(stackClientFile?.content).toContain('basePath: "/api/data"');
		expect(stackClientFile?.content).toContain('basePath: "/pages"');
		expect(stackClientFile?.content).toContain("queryClient,");
		expect(stackClientFile?.content).not.toMatch(
			/aiChat: aiChatClientPlugin\(\{[^}]*apiBaseURL/s,
		);
		expect(stackClientFile?.content).toContain(
			"uiBuilder: uiBuilderClientPlugin(),",
		);
		expect(stackClientFile?.content).toContain(
			"formBuilder: formBuilderClientPlugin(),",
		);
		expect(stackClientFile?.content).toContain(
			"comments: commentsClientPlugin(),",
		);
		expect(stackClientFile?.content).toContain("kanban: kanbanClientPlugin(),");
		expect(stackClientFile?.content).not.toContain('"ai-chat":');
		expect(stackClientFile?.content).not.toContain('"ui-builder":');
		expect(stackClientFile?.content).not.toContain('"form-builder":');
	});

	it("renders ai-chat backend plugin with openai model and public mode", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		expect(stackFile?.content).toContain(
			'aiChat: aiChatBackendPlugin({ model: openai("gpt-4o-mini"), access: "public" }),',
		);
		expect(stackFile?.content).toContain(
			'import { openai } from "@ai-sdk/openai"',
		);

		const pagesLayoutFile = plan.files.find((file) =>
			file.path.endsWith("app/pages/client-layout.tsx"),
		);
		// PageAIContextProvider belongs in the root layout, not the pages layout
		expect(pagesLayoutFile?.content).not.toContain("PageAIContextProvider");
		expect(pagesLayoutFile?.content).toContain(
			'import { ChatLayout } from "@btst/plugin-ai-chat/client"',
		);
		expect(pagesLayoutFile?.content).toContain('layout="widget"');
		expect(pagesLayoutFile?.content).not.toContain('mode: "public" as const,');
		expect(pagesLayoutFile?.content).not.toContain("overrides=");
		// Widget must be hidden on the chat route itself
		expect(pagesLayoutFile?.content).toContain("usePathname");
		expect(pagesLayoutFile?.content).toContain(
			'pathname.startsWith("/pages/chat")',
		);
		expect(pagesLayoutFile?.content).not.toContain('"ai-chat":');
	});

	it("renders cms backend plugin with default article content type", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		expect(stackFile?.content).toContain("cms: cmsBackendPlugin({");
		expect(stackFile?.content).toContain('slug: "article"');
		expect(stackFile?.content).toContain('import { z } from "zod"');
		// Without ui-builder, UI_BUILDER_CONTENT_TYPE should not appear
		expect(stackFile?.content).not.toContain("UI_BUILDER_CONTENT_TYPE");
	});

	it("renders comments backend plugin with compile-safe placeholder config", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["comments"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		expect(stackFile?.content).toContain(
			"comments: commentsBackendPlugin({ allowPosting: false }),",
		);

		const stackClientFile = plan.files.find((file) =>
			file.path.endsWith("stack-client.tsx"),
		);
		expect(stackClientFile?.content).toContain(
			"comments: commentsClientPlugin(),",
		);
	});

	it("renders Media with the local storage adapter instead of an unsafe placeholder", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["media"],
			alias: "@/",
			cssFile: "app/globals.css",
		});

		const stackFile = plan.files.find((file) => file.path.endsWith("stack.ts"));
		expect(stackFile?.content).toContain(
			"media: mediaBackendPlugin({ storageAdapter: localAdapter() }),",
		);
		expect(stackFile?.content).toContain(
			'import { localAdapter } from "@btst/plugin-media/api/adapters/local"',
		);
		expect(stackFile?.content).not.toContain("undefined as any");
	});

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"emits plugin-only Media and Route Docs factories for %s",
		async (framework) => {
			const browserSiteURLExpression =
				framework === "nextjs"
					? "process.env.NEXT_PUBLIC_SITE_URL"
					: "import.meta.env.VITE_PUBLIC_SITE_URL";
			const migrationBrowserBaseURLExpression =
				framework === "nextjs"
					? "process.env.NEXT_PUBLIC_BASE_URL"
					: "import.meta.env.VITE_BASE_URL";
			const migrationServerBaseURLExpression =
				framework === "nextjs"
					? "process.env.NEXT_PUBLIC_BASE_URL"
					: "import.meta.env.VITE_BASE_URL";
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["media", "route-docs"],
				alias: "@/",
				cssFile:
					framework === "nextjs" ? "app/globals.css" : "src/styles/app.css",
			});
			const stackClientFile = plan.files.find((file) =>
				file.path.endsWith("stack-client.tsx"),
			);
			const stackClientServerFile = plan.files.find((file) =>
				file.path.endsWith("stack-client.server.ts"),
			);
			const pagesLayoutFile = plan.files.find((file) =>
				file.content.includes("<StackProvider"),
			);

			expect(stackClientFile?.content).toContain("media: mediaClientPlugin(),");
			expect(stackClientFile?.content).toContain("@btst/plugin-media/client");
			expect(plan.cssImports).toContain("@btst/plugin-media/css");
			expect(plan.extraPackageVersions?.["@btst/plugin-media"]).toBe(
				"1.1.1-beta.1",
			);
			expect(stackClientFile?.content).toContain(
				"routeDocs: routeDocsClientPlugin(),",
			);
			expect(stackClientFile?.content).not.toContain("apiBaseURL:");
			expect(stackClientFile?.content).not.toContain("siteBasePath:");
			expect(stackClientFile?.content).toContain(browserSiteURLExpression);
			expect(stackClientFile?.content).toContain(
				migrationBrowserBaseURLExpression,
			);
			expect(stackClientServerFile?.content).toContain(
				migrationServerBaseURLExpression,
			);
			if (framework !== "nextjs") {
				expect(stackClientFile?.content).not.toContain("VITE_PUBLIC_BASE_URL");
				expect(stackClientServerFile?.content).not.toContain(
					"VITE_PUBLIC_BASE_URL",
				);
			}
			expect(stackClientFile?.content).toContain(
				"const siteOrigin = getSiteOrigin(options?.siteOrigin)",
			);
			expect(stackClientFile?.content).toContain(
				"if (serverOrigin) return serverOrigin",
			);
			expect(stackClientFile?.content).toContain(
				"if (process.env.BTST_SITE_URL) return process.env.BTST_SITE_URL",
			);
			expect(pagesLayoutFile?.content).not.toContain("as never");
			expect(pagesLayoutFile?.content).not.toContain('"media": {');
			expect(pagesLayoutFile?.content).not.toContain("queryClient:");
		},
	);

	it("uses shared query client utility in react-router pages route template", async () => {
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/app.css",
		});

		const pagesRouteFile = plan.files.find((file) =>
			file.path.endsWith("routes/pages/$.tsx"),
		);
		expect(pagesRouteFile).toBeDefined();
		expect(pagesRouteFile?.content).toContain(
			'import { getOrCreateQueryClient } from "@/lib/query-client"',
		);
		expect(pagesRouteFile?.content).toContain(
			"getQueryClient: getOrCreateQueryClient",
		);
		expect(pagesRouteFile?.content).not.toContain("new QueryClient()");
	});

	it("uses shared query client utility in tanstack pages route template", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "src/styles/app.css",
		});

		const pagesRouteFile = plan.files.find((file) =>
			file.path.endsWith("routes/pages/$.tsx"),
		);
		expect(pagesRouteFile).toBeDefined();
		expect(pagesRouteFile?.content).toContain(
			'import { getOrCreateQueryClient } from "@/lib/query-client"',
		);
		expect(pagesRouteFile?.content).toContain(
			"getQueryClient: getOrCreateQueryClient",
		);
		expect(pagesRouteFile?.content).not.toContain("context.queryClient");
	});

	it("always generates app/routes/pages/_layout.tsx for react-router regardless of plugin selection", async () => {
		// Regression: the playground skeleton's routes.ts hard-references this file
		// via layout("routes/pages/_layout.tsx", [...]), so it must always be present.
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "memory",
			plugins: [],
			alias: "~/",
			cssFile: "app/app.css",
		});

		const layoutPath = "app/routes/pages/_layout.tsx";
		expect(plan.files.map((f) => f.path)).toContain(layoutPath);
		expect(plan.pagesLayoutPath).toBe(layoutPath);
	});

	it("always generates src/routes/pages/route.tsx for tanstack regardless of plugin selection", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "memory",
			plugins: [],
			alias: "@/",
			cssFile: "src/styles/globals.css",
		});

		const layoutPath = "src/routes/pages/route.tsx";
		expect(plan.files.map((f) => f.path)).toContain(layoutPath);
		expect(plan.pagesLayoutPath).toBe(layoutPath);
	});

	it("builds expected files for react-router including pages layout", async () => {
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "memory",
			plugins: ["blog"],
			alias: "~/",
			cssFile: "app/app.css",
		});

		const paths = plan.files.map((f) => f.path);
		expect(paths).toEqual(
			expect.arrayContaining([
				"app/lib/stack.ts",
				"app/lib/stack-client.tsx",
				"app/lib/query-client.ts",
				"app/routes/api/data/$.ts",
				"app/routes/pages/$.tsx",
				"app/routes/pages/_layout.tsx",
			]),
		);
		// Navbar + mode-toggle for react-router
		expect(paths).toContain("app/components/navbar.tsx");
		expect(paths).toContain("app/components/mode-toggle.tsx");
		// Blog triggers sitemap
		expect(paths).toContain("app/routes/sitemap.xml.ts");
		expect(plan.pagesLayoutPath).toBe("app/routes/pages/_layout.tsx");

		const layoutFile = plan.files.find((f) => f.path.endsWith("_layout.tsx"));
		expect(layoutFile?.content).toContain(
			'import { StackProvider } from "@btst/stack/context"',
		);
		expect(layoutFile?.content).toContain(
			'import { reactRouter } from "@btst/stack/react-router"',
		);
		expect(layoutFile?.content).toContain("router={reactRouter()}");
		expect(layoutFile?.content).toContain("stack={browserStack}");
		expect(layoutFile?.content).not.toContain("navigate: (path");
		expect(layoutFile?.content).not.toContain("RouterLink");
		expect(layoutFile?.content).not.toContain("router.push");
		expect(layoutFile?.content).not.toContain("router.replace");
		expect(layoutFile?.content).not.toContain("router.refresh");
	});

	it("builds expected files for tanstack including pages layout", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "src/styles/globals.css",
		});

		const paths = plan.files.map((f) => f.path);
		expect(paths).toEqual(
			expect.arrayContaining([
				"src/lib/stack.ts",
				"src/lib/stack-client.tsx",
				"src/lib/query-client.ts",
				"src/routes/api/data/$.ts",
				"src/routes/pages/$.tsx",
				"src/routes/pages/route.tsx",
			]),
		);
		// Navbar + mode-toggle for tanstack
		expect(paths).toContain("src/components/navbar.tsx");
		expect(paths).toContain("src/components/mode-toggle.tsx");
		// Blog triggers sitemap
		expect(paths).toContain("src/routes/sitemap[.]xml.ts");
		expect(plan.pagesLayoutPath).toBe("src/routes/pages/route.tsx");

		const layoutFile = plan.files.find((f) => f.path.endsWith("route.tsx"));
		expect(layoutFile?.content).toContain(
			'import { StackProvider } from "@btst/stack/context"',
		);
		expect(layoutFile?.content).toContain(
			'import { tanstackRouter } from "@btst/stack/tanstack"',
		);
		expect(layoutFile?.content).toContain("router={tanstackRouter()}");
		expect(layoutFile?.content).toContain("stack={browserStack}");
		expect(layoutFile?.content).not.toContain("navigate: (path");
		expect(layoutFile?.content).not.toContain("RouterLink");
		expect(layoutFile?.content).toContain('createFileRoute("/pages")');
		expect(layoutFile?.content).not.toContain("router.push");
		expect(layoutFile?.content).not.toContain("router.replace");
	});

	it.each([
		{
			framework: "nextjs" as const,
			authRefresh: "frameworkRouter.refresh()",
			authClientPath: "lib/auth-client.ts",
		},
		{
			framework: "react-router" as const,
			authRefresh: "revalidator.revalidate()",
			authClientPath: "app/lib/auth-client.ts",
		},
		{
			framework: "tanstack" as const,
			authRefresh: "frameworkRouter.invalidate()",
			authClientPath: "src/lib/auth-client.ts",
		},
	])(
		"generates the minimal Better Auth UI bridge for $framework",
		async ({ framework, authRefresh, authClientPath }) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "drizzle",
				plugins: ["better-auth-ui"],
				alias: framework === "react-router" ? "~/" : "@/",
				cssFile:
					framework === "nextjs"
						? "app/globals.css"
						: framework === "react-router"
							? "app/app.css"
							: "src/styles.css",
			});

			const stack = plan.files.find((file) =>
				file.path.endsWith("lib/stack.ts"),
			);
			const client = plan.files.find((file) =>
				file.path.endsWith("lib/stack-client.tsx"),
			);
			const authClient = plan.files.find(
				(file) => file.path === authClientPath,
			);
			const provider = plan.files.find((file) =>
				file.content.includes("<StackProvider"),
			);

			expect(PLUGINS.map((plugin) => plugin.key)).toContain("better-auth-ui");
			expect(PLUGIN_ROUTES["better-auth-ui"]).toEqual(
				expect.arrayContaining([
					"/pages/auth/sign-in",
					"/pages/account/account",
					"/pages/account/security",
				]),
			);
			expect(PLUGIN_ROUTES["better-auth-ui"]).toContain(
				"/pages/auth/verify-email",
			);
			expect(PLUGIN_ROUTES["better-auth-ui"]).not.toContain(
				"/pages/account/api-keys",
			);
			expect(stack?.content).not.toContain("better-auth");
			expect(stack?.content).not.toContain("transaction: true");
			expect(client?.content).toContain(
				'import { accountClientPlugin, authClientPlugin } from "@btst/better-auth-ui/client"',
			);
			expect(client?.content).toContain("auth: authClientPlugin(),");
			expect(client?.content).toContain("account: accountClientPlugin(),");
			expect(client?.content).not.toContain("organizationClientPlugin");
			expect(authClient?.content).toContain(
				'import { createAuthClient } from "better-auth/react"',
			);
			expect(authClient?.content).toContain('basePath: "/api/auth"');
			expect(provider?.content).toContain("authClient");
			expect(provider?.content).toContain(authRefresh);
			expect(provider?.content).toContain(
				'redirectTo: "/pages/account/account"',
			);
			expect(provider?.content).not.toContain("account: true");
			expect(provider?.content).not.toContain("organization:");
			expect(provider?.content).not.toContain("apiKey:");
			expect(provider?.content).not.toContain("passkey:");
			expect(plan.cssImports).toContain("@btst/better-auth-ui/css");
			expect(plan.extraPackageVersions).toMatchObject({
				"@btst/better-auth-ui": "3.0.4-beta.2",
				"better-auth": "1.7.30",
			});
		},
	);

	it.each([
		{
			framework: "nextjs" as const,
			primaryProviderPath: "app/pages/client-layout.tsx",
			cssFile: "app/globals.css",
		},
		{
			framework: "react-router" as const,
			primaryProviderPath: "app/routes/pages/_layout.tsx",
			cssFile: "app/app.css",
		},
		{
			framework: "tanstack" as const,
			primaryProviderPath: "src/routes/pages/route.tsx",
			cssFile: "src/styles/globals.css",
		},
	])(
		"keeps Better Auth UI state out of embedded $framework providers",
		async ({ framework, primaryProviderPath, cssFile }) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "drizzle",
				plugins: [
					"better-auth-ui",
					"ai-chat",
					"cms",
					"ui-builder",
					"form-builder",
					"kanban",
				],
				alias: framework === "react-router" ? "~/" : "@/",
				cssFile,
			});

			const primaryProvider = plan.files.find(
				(file) => file.path === primaryProviderPath,
			);
			const embeddedProviders = plan.files.filter(
				(file) =>
					file.path !== primaryProviderPath &&
					file.content.includes("<StackProvider"),
			);

			expect(primaryProvider?.content).toContain("authClient");
			expect(embeddedProviders).toHaveLength(3);
			for (const provider of embeddedProviders) {
				expect(provider.content).toContain("kanban: {");
				expect(provider.content).not.toContain("authClient");
				expect(provider.content).not.toContain("frameworkRouter.refresh");
				expect(provider.content).not.toContain("frameworkRouter.invalidate");
				expect(provider.content).not.toContain("revalidator.revalidate");
			}
		},
	);

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"uses entry factories and shared provider wiring in every %s scaffold",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: [
					"blog",
					"ai-chat",
					"cms",
					"form-builder",
					"ui-builder",
					"kanban",
					"comments",
					"media",
				],
				alias: framework === "react-router" ? "~/" : "@/",
				cssFile:
					framework === "nextjs" ? "app/globals.css" : "src/styles/globals.css",
			});

			const routerFactory =
				framework === "nextjs"
					? "nextRouter()"
					: framework === "react-router"
						? "reactRouter()"
						: "tanstackRouter()";
			const pageFactory =
				framework === "nextjs"
					? "createNextPage"
					: framework === "react-router"
						? "createReactRouterPage"
						: "createTanStackPageOptions";
			const apiFactory =
				framework === "nextjs"
					? "toNextRouteHandlers"
					: framework === "react-router"
						? "toReactRouterHandlers"
						: "toTanStackHandlers";

			const pageRoute = plan.files.find(
				(file) =>
					file.path.includes("routes/pages/$.tsx") ||
					file.path.includes("app/(request)/pages/[[...all]]/page.tsx"),
			);
			const apiRoute = plan.files.find(
				(file) =>
					file.path.includes("api/data") &&
					(file.path.endsWith("route.ts") || file.path.endsWith("$.ts")),
			);
			expect(pageRoute?.content).toContain(pageFactory);
			expect(pageRoute?.content).not.toContain(".router.getRoute(");
			expect(apiRoute?.content).toContain(apiFactory);

			const providerFiles = plan.files.filter((file) =>
				file.content.includes("<StackProvider"),
			);
			expect(providerFiles.length).toBeGreaterThan(0);
			for (const file of providerFiles) {
				expect(file.content, file.path).toContain(`router={${routerFactory}}`);
				expect(file.content, file.path).toContain("stack={browserStack}");
				expect(file.content, file.path).not.toContain("StackProvider<");
				expect(file.content, file.path).not.toContain("as never");
				expect(file.content, file.path).not.toContain("apiBaseURL: baseURL");
				expect(file.content, file.path).not.toContain(
					'apiBasePath: "/api/data"',
				);
				expect(file.content, file.path).not.toContain("navigate: (path");
				expect(file.content, file.path).not.toContain("Link: (");
			}
		},
	);

	// ── New template tests (Phase 2) ────────────────────────────────────────

	it.each(["nextjs", "react-router", "tanstack"] as const)(
		"always emits navbar and mode-toggle for %s",
		async (framework) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: [],
				alias: "@/",
				cssFile:
					framework === "nextjs" ? "app/globals.css" : "src/styles/globals.css",
			});
			const paths = plan.files.map((f) => f.path);
			const componentDir =
				framework === "react-router"
					? "app/components"
					: framework === "tanstack"
						? "src/components"
						: "components";
			expect(paths).toContain(`${componentDir}/navbar.tsx`);
			expect(paths).toContain(`${componentDir}/mode-toggle.tsx`);

			const navbar = plan.files.find((f) => f.path.endsWith("navbar.tsx"));
			expect(navbar?.content).toContain("export function Navbar()");
			expect(navbar?.content).toContain("ModeToggle");
			const modeToggle = plan.files.find((f) =>
				f.path.endsWith("mode-toggle.tsx"),
			);
			expect(modeToggle?.content).toContain("export function ModeToggle()");
			expect(modeToggle?.content).toContain("useTheme");
		},
	);

	it("emits sitemap.ts for nextjs when blog plugin selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/sitemap.ts");
		const sitemap = plan.files.find((f) => f.path === "app/sitemap.ts");
		expect(sitemap?.content).toContain("stack.generateSitemap()");
		expect(sitemap?.content).toContain("getStackClientForRequest");
		expect(sitemap?.content).toContain("MetadataRoute.Sitemap");
	});

	it("emits sitemap.ts for nextjs when cms plugin selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.files.map((f) => f.path)).toContain("app/sitemap.ts");
	});

	it("does NOT emit sitemap for nextjs when no blog/cms/kanban plugins selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.files.map((f) => f.path)).not.toContain("app/sitemap.ts");
	});

	it("emits sitemap.xml.ts for react-router when cms plugin selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "memory",
			plugins: ["cms"],
			alias: "~/",
			cssFile: "app/app.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/routes/sitemap.xml.ts");
		const sitemap = plan.files.find(
			(f) => f.path === "app/routes/sitemap.xml.ts",
		);
		expect(sitemap?.content).toContain("sitemapEntryToXmlString");
		expect(sitemap?.content).toContain("application/xml");
	});

	it("emits sitemap.xml.ts for tanstack when kanban plugin selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "memory",
			plugins: ["kanban"],
			alias: "@/",
			cssFile: "src/styles/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("src/routes/sitemap[.]xml.ts");
		const sitemap = plan.files.find(
			(f) => f.path === "src/routes/sitemap[.]xml.ts",
		);
		expect(sitemap?.content).toContain("createFileRoute");
		expect(sitemap?.content).toContain("sitemapEntryToXmlString");
	});

	it("emits next.config.ts for nextjs when ai-chat selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("next.config.ts");
		const config = plan.files.find((f) => f.path === "next.config.ts");
		expect(config?.content).toContain("NEXT_PUBLIC_HAS_OPENAI_KEY");
		expect(config?.content).not.toContain("remotePatterns");
	});

	it("emits next.config.ts with images when media selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["media"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const config = plan.files.find((f) => f.path === "next.config.ts");
		expect(config?.content).toContain("remotePatterns");
		expect(config?.content).not.toContain("NEXT_PUBLIC_HAS_OPENAI_KEY");
		expect(config?.content).not.toContain("@tailwindcss/turbopack");
	});

	it("retains native Tailwind processing when generating the Next.js config", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat", "media"],
			alias: "@/",
			cssFile: "app/globals.css",
			hasTailwindTurbopack: true,
		});
		const config = plan.files.find((file) => file.path === "next.config.ts");
		expect(config?.content).toContain('loaders: ["@tailwindcss/turbopack"]');
		expect(config?.content).toContain('as: "*.css"');
		expect(config?.content).toContain("NEXT_PUBLIC_HAS_OPENAI_KEY");
		expect(config?.content).toContain("remotePatterns");
	});

	it("emits next.config.ts with both env and images when ai-chat + media selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat", "media"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const config = plan.files.find((f) => f.path === "next.config.ts");
		expect(config?.content).toContain("NEXT_PUBLIC_HAS_OPENAI_KEY");
		expect(config?.content).toContain("remotePatterns");
	});

	it("does NOT emit next.config.ts for nextjs when no ai-chat or media selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.files.map((f) => f.path)).not.toContain("next.config.ts");
	});

	it("does NOT emit next.config.ts for react-router or tanstack", async () => {
		for (const framework of ["react-router", "tanstack"] as const) {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["ai-chat", "media"],
				alias: "@/",
				cssFile: "src/styles/globals.css",
			});
			expect(plan.files.map((f) => f.path)).not.toContain("next.config.ts");
		}
	});

	it("emits generateMetadata export in nextjs pages-route", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: [],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const pagesRoute = plan.files.find(
			(f) => f.path === "app/(request)/pages/[[...all]]/page.tsx",
		);
		expect(pagesRoute?.content).toContain("generateMetadata");
		expect(pagesRoute?.content).toContain("createNextPage");
	});

	it("emits SSG pages for nextjs when blog selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/(static)/pages/ssg-blog/page.tsx");
		expect(paths).toContain("app/(static)/pages/ssg-blog/[slug]/page.tsx");

		const blogList = plan.files.find(
			(f) => f.path === "app/(static)/pages/ssg-blog/page.tsx",
		);
		expect(blogList?.content).toContain("generateStaticParams");
		expect(blogList?.content).toContain("prefetchForRoute");
		expect(blogList?.content).toContain("revalidate = 3600");
	});

	it("emits SSG CMS page for nextjs when cms selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/(static)/pages/ssg-cms/[typeSlug]/page.tsx");
		expect(paths).not.toContain("app/(static)/pages/ssg-blog/page.tsx");
	});

	it("emits SSG forms page for nextjs when form-builder selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "prisma",
			plugins: ["form-builder"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.files.map((f) => f.path)).toContain(
			"app/(static)/pages/ssg-forms/page.tsx",
		);
	});

	it("emits SSG kanban page for nextjs when kanban selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["kanban"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.files.map((f) => f.path)).toContain(
			"app/(static)/pages/ssg-kanban/page.tsx",
		);
	});

	it("redirects legacy static management URLs to request-authorized routes without reading private data", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "prisma",
			plugins: ["cms", "form-builder", "kanban"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		for (const slug of ["cms", "forms", "kanban"]) {
			const page = plan.files.find((file) =>
				file.path.includes(`/ssg-${slug}/`),
			)!;
			expect(page.content).toContain(
				'import { redirect } from "next/navigation"',
			);
			expect(page.content).toContain(`/pages/${slug}`);
			expect(page.content).not.toMatch(
				/myStack|prefetchForRoute|HydrationBoundary|PageComponent|generateStaticParams/,
			);
		}
	});

	it("does NOT emit SSG pages for react-router or tanstack", async () => {
		for (const framework of ["react-router", "tanstack"] as const) {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "prisma",
				plugins: ["blog", "cms", "form-builder", "kanban"],
				alias: "@/",
				cssFile: "src/styles/globals.css",
			});
			const paths = plan.files.map((f) => f.path);
			expect(paths.some((p) => p.includes("ssg-"))).toBe(false);
		}
	});

	it("emits public-chat page for nextjs when ai-chat selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/public-chat/page.tsx");
		expect(paths).toContain("app/public-chat/client.tsx");
		const page = plan.files.find((f) => f.path === "app/public-chat/page.tsx");
		const client = plan.files.find(
			(f) => f.path === "app/public-chat/client.tsx",
		);
		expect(page?.content).toContain("getServerClientOriginsFromHeaders");
		expect(page?.content).toContain("clientOrigins={clientOrigins}");
		expect(client?.content).toContain("ChatLayout");
		expect(client?.content).toContain(
			"getStackClient(queryClient, clientOrigins)",
		);
		expect(client?.content).toContain("stack={browserStack}");
		expect(client?.content).not.toContain("createClientStack");
		expect(client?.content).not.toContain('<ChatLayout mode="public"');
		expect(client?.content).not.toContain("overrides=");
		expect(client?.content).not.toContain('"ai-chat":');
	});

	it("emits public-chat route for react-router when ai-chat selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "~/",
			cssFile: "app/app.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/routes/public-chat.tsx");
		const route = plan.files.find(
			(f) => f.path === "app/routes/public-chat.tsx",
		);
		expect(route?.content).toContain("ChatLayout");
		expect(route?.content).toContain("getServerClientOrigins");
		expect(route?.content).toContain(
			"getStackClient(queryClient, { apiOrigin, siteOrigin })",
		);
		expect(route?.content).toContain("stack={browserStack}");
		expect(route?.content).not.toContain("createClientStack");
		expect(route?.content).not.toContain('<ChatLayout mode="public"');
	});

	it("emits public-chat route for tanstack when ai-chat selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "@/",
			cssFile: "src/styles/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("src/routes/public-chat.tsx");
		const route = plan.files.find(
			(f) => f.path === "src/routes/public-chat.tsx",
		);
		expect(route?.content).toContain("createFileRoute");
		expect(route?.content).toContain("ChatLayout");
		expect(route?.content).toContain("getTrustedClientOrigins");
		expect(route?.content).toContain(
			"getStackClient(queryClient, { apiOrigin, siteOrigin })",
		);
		expect(route?.content).toContain("stack={browserStack}");
		expect(route?.content).not.toContain("createClientStack");
		expect(route?.content).not.toContain('<ChatLayout mode="public"');
	});

	it("does NOT emit public-chat routes when ai-chat not selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.files.map((f) => f.path)).not.toContain(
			"app/public-chat/page.tsx",
		);
	});

	it("emits form-demo page for nextjs when form-builder selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "prisma",
			plugins: ["form-builder"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/form-demo/[slug]/page.tsx");
		expect(paths).toContain("app/form-demo/[slug]/client.tsx");
		const page = plan.files.find(
			(f) => f.path === "app/form-demo/[slug]/page.tsx",
		);
		const client = plan.files.find(
			(f) => f.path === "app/form-demo/[slug]/client.tsx",
		);
		expect(page?.content).toContain("getServerClientOriginsFromHeaders");
		expect(page?.content).toContain("clientOrigins={clientOrigins}");
		expect(client?.content).toContain("FormRenderer");
		expect(client?.content).toContain(
			"getStackClient(queryClient, clientOrigins)",
		);
	});

	it("emits form-demo route for react-router when form-builder selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "prisma",
			plugins: ["form-builder"],
			alias: "~/",
			cssFile: "app/app.css",
		});
		const route = plan.files.find((f) => f.path === "app/routes/form-demo.tsx");
		expect(route?.content).toContain("getServerClientOrigins");
		expect(route?.content).toContain(
			"getStackClient(queryClient, { apiOrigin, siteOrigin })",
		);
	});

	it("emits form-demo route for tanstack when form-builder selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "prisma",
			plugins: ["form-builder"],
			alias: "@/",
			cssFile: "src/styles/globals.css",
		});
		const route = plan.files.find(
			(f) => f.path === "src/routes/form-demo.$slug.tsx",
		);
		expect(route?.content).toContain("getTrustedClientOrigins");
		expect(route?.content).toContain(
			"getStackClient(queryClient, { apiOrigin, siteOrigin })",
		);
	});

	it("emits preview pages for nextjs when ui-builder selected (with cms)", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["cms", "ui-builder"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		const paths = plan.files.map((f) => f.path);
		expect(paths).toContain("app/preview/[slug]/page.tsx");
		expect(paths).toContain("app/preview/[slug]/client.tsx");
		const client = plan.files.find(
			(f) => f.path === "app/preview/[slug]/client.tsx",
		);
		const page = plan.files.find(
			(f) => f.path === "app/preview/[slug]/page.tsx",
		);
		expect(page?.content).toContain("getServerClientOriginsFromHeaders");
		expect(page?.content).toContain("clientOrigins={clientOrigins}");
		expect(client?.content).toContain("PageRenderer");
		expect(client?.content).not.toContain("defaultComponentRegistry");
		expect(client?.content).not.toContain("componentRegistry=");
		expect(client?.content).toContain(
			"getStackClient(queryClient, clientOrigins)",
		);
		expect(client?.content).toContain("stack={browserStack}");
		expect(client?.content).not.toContain("StackProvider<");
		expect(client?.content).not.toContain('"ui-builder":');
	});

	it("emits preview route for react-router when ui-builder selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "react-router",
			adapter: "memory",
			plugins: ["cms", "ui-builder"],
			alias: "~/",
			cssFile: "app/app.css",
		});
		expect(plan.files.map((f) => f.path)).toContain("app/routes/preview.tsx");
		const preview = plan.files.find((f) => f.path === "app/routes/preview.tsx");
		expect(preview?.content).toContain("getServerClientOrigins");
		expect(preview?.content).toContain(
			"getStackClient(queryClient, { apiOrigin, siteOrigin })",
		);
		expect(preview?.content).toContain("stack={browserStack}");
		expect(preview?.content).not.toContain("defaultComponentRegistry");
		expect(preview?.content).not.toContain("componentRegistry=");
		expect(preview?.content).not.toContain("StackProvider<");
		expect(preview?.content).not.toContain('"ui-builder":');
	});

	it("emits preview route for tanstack when ui-builder selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "tanstack",
			adapter: "memory",
			plugins: ["cms", "ui-builder"],
			alias: "@/",
			cssFile: "src/styles/globals.css",
		});
		expect(plan.files.map((f) => f.path)).toContain(
			"src/routes/preview.$slug.tsx",
		);
		const preview = plan.files.find(
			(f) => f.path === "src/routes/preview.$slug.tsx",
		);
		expect(preview?.content).toContain("getTrustedClientOrigins");
		expect(preview?.content).toContain(
			"getStackClient(queryClient, { apiOrigin, siteOrigin })",
		);
		expect(preview?.content).toContain("stack={browserStack}");
		expect(preview?.content).not.toContain("defaultComponentRegistry");
		expect(preview?.content).not.toContain("componentRegistry=");
		expect(preview?.content).not.toContain("StackProvider<");
		expect(preview?.content).not.toContain('"ui-builder":');
	});

	it.each([
		["nextjs", "app/preview/[slug]/client.tsx", "app/globals.css"],
		["react-router", "app/routes/preview.tsx", "app/app.css"],
		["tanstack", "src/routes/preview.$slug.tsx", "src/styles/globals.css"],
	] as const)(
		"emits required Kanban overrides in the %s UI Builder preview",
		async (framework, previewPath, cssFile) => {
			const plan = await buildScaffoldPlan({
				framework,
				adapter: "memory",
				plugins: ["cms", "ui-builder", "kanban"],
				alias: "@/",
				cssFile,
			});
			const preview = plan.files.find((file) => file.path === previewPath);

			expect(preview?.content).toContain("kanban: {");
			expect(preview?.content).toContain("resolveUser: async () => null");
			expect(preview?.content).toContain("searchUsers: async () => []");
			expect(preview?.content).not.toContain("StackProvider<");
		},
	);

	it("returns cssImports for selected plugins", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["blog", "ai-chat"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.cssImports).toContain("@btst/plugin-blog/css");
		expect(plan.cssImports).toContain("@btst/plugin-ai-chat/css");
		expect(plan.cssImports.every((c) => !c.includes("open-api"))).toBe(true);
	});

	it("returns extraPackages for ai-chat and deduplicates them", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: ["ai-chat"],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.extraPackages).toContain("@ai-sdk/openai");
		expect(plan.extraPackages).toContain("ai");
		expect(plan.extraPackages.length).toBe(new Set(plan.extraPackages).size);
	});

	it("returns empty cssImports and extraPackages when no plugins selected", async () => {
		const plan = await buildScaffoldPlan({
			framework: "nextjs",
			adapter: "memory",
			plugins: [],
			alias: "@/",
			cssFile: "app/globals.css",
		});
		expect(plan.cssImports).toEqual([]);
		expect(plan.extraPackages).toEqual([]);
	});
});
