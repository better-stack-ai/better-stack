import { ADAPTERS, PLUGINS } from "./constants";
import { renderTemplate } from "./render-template";
import { TESTED_INSTALLATION_SET } from "./installation-set";
import type {
	Adapter,
	AliasPrefix,
	FileWritePlanItem,
	Framework,
	PluginKey,
	ScaffoldPlan,
} from "../types";

interface BuildScaffoldPlanInput {
	framework: Framework;
	adapter: Adapter;
	plugins: PluginKey[];
	alias: AliasPrefix;
	cssFile: string;
	hasTailwindTurbopack?: boolean;
}

function getFrameworkPaths(framework: Framework, cssFile: string) {
	if (framework === "nextjs") {
		const prefix = cssFile.startsWith("src/") ? "src/" : "";
		return {
			stackPath: `${prefix}lib/stack.ts`,
			stackClientPath: `${prefix}lib/stack-client.tsx`,
			authClientPath: `${prefix}lib/auth-client.ts`,
			stackClientServerPath: `${prefix}lib/stack-client.server.ts`,
			stackClientOriginsPath: undefined,
			queryClientPath: `${prefix}lib/query-client.ts`,
			apiRoutePath: `${prefix}app/api/data/[[...all]]/route.ts`,
			pageRoutePath: `${prefix}app/(request)/pages/[[...all]]/page.tsx`,
			pagesLayoutPath: `${prefix}app/(request)/pages/layout.tsx`,
			pagesStaticLayoutPath: `${prefix}app/(static)/pages/layout.tsx`,
			pagesClientLayoutPath: `${prefix}app/pages/client-layout.tsx`,
			layoutPatchTarget: `${prefix}app/layout.tsx`,
		};
	}

	if (framework === "react-router") {
		return {
			stackPath: "app/lib/stack.ts",
			stackClientPath: "app/lib/stack-client.tsx",
			authClientPath: "app/lib/auth-client.ts",
			stackClientServerPath: "app/lib/stack-client.server.ts",
			stackClientOriginsPath: undefined,
			queryClientPath: "app/lib/query-client.ts",
			apiRoutePath: "app/routes/api/data/$.ts",
			pageRoutePath: "app/routes/pages/$.tsx",
			pagesLayoutPath: "app/routes/pages/_layout.tsx",
			pagesStaticLayoutPath: undefined,
			pagesClientLayoutPath: undefined,
			layoutPatchTarget: "app/root.tsx",
		};
	}

	return {
		stackPath: "src/lib/stack.ts",
		stackClientPath: "src/lib/stack-client.tsx",
		authClientPath: "src/lib/auth-client.ts",
		stackClientServerPath: "src/lib/stack-client.server.ts",
		stackClientOriginsPath: "src/lib/stack-client.origins.ts",
		queryClientPath: "src/lib/query-client.ts",
		apiRoutePath: "src/routes/api/data/$.ts",
		pageRoutePath: "src/routes/pages/$.tsx",
		pagesLayoutPath: "src/routes/pages/route.tsx",
		pagesStaticLayoutPath: undefined,
		pagesClientLayoutPath: undefined,
		layoutPatchTarget: "src/routes/__root.tsx",
	};
}

function getPublicSiteURLVar(framework: Framework) {
	if (framework === "nextjs") return "NEXT_PUBLIC_SITE_URL";
	return "VITE_PUBLIC_SITE_URL";
}

function getPublicApiURLVar(framework: Framework) {
	if (framework === "nextjs") return "NEXT_PUBLIC_API_URL";
	return "VITE_PUBLIC_API_URL";
}

function getMigrationBaseURLVar(framework: Framework) {
	if (framework === "nextjs") return "NEXT_PUBLIC_BASE_URL";
	return "VITE_BASE_URL";
}

function getBrowserSiteURLExpression(framework: Framework) {
	if (framework === "nextjs") return "process.env.NEXT_PUBLIC_SITE_URL";
	return "import.meta.env.VITE_PUBLIC_SITE_URL";
}

function getBrowserApiURLExpression(framework: Framework) {
	if (framework === "nextjs") return "process.env.NEXT_PUBLIC_API_URL";
	return "import.meta.env.VITE_PUBLIC_API_URL";
}

function getMigrationBrowserBaseURLExpression(framework: Framework) {
	if (framework === "nextjs") return "process.env.NEXT_PUBLIC_BASE_URL";
	return "import.meta.env.VITE_BASE_URL";
}

function getMigrationServerBaseURLExpression(framework: Framework) {
	if (framework === "nextjs") return "process.env.NEXT_PUBLIC_BASE_URL";
	return "import.meta.env.VITE_BASE_URL";
}

function getPagesLayoutFilePath(framework: Framework): string {
	if (framework === "nextjs") return "app/pages/client-layout.tsx";
	if (framework === "react-router") return "app/routes/pages/_layout.tsx";
	return "src/routes/pages/route.tsx";
}

function buildPluginTemplateContext(
	selectedPlugins: PluginKey[],
	framework: Framework,
	alias: AliasPrefix,
) {
	const metas = PLUGINS.filter((plugin) =>
		selectedPlugins.includes(plugin.key),
	);
	const hasUiBuilder = selectedPlugins.includes("ui-builder");
	const hasJobBoard = selectedPlugins.includes("job-board");
	const hasSchool = selectedPlugins.includes("school");
	const hasEcommerce = selectedPlugins.includes("ecommerce");
	const hasAffiliateBridges =
		selectedPlugins.includes("affiliate") &&
		selectedPlugins.some((key) =>
			["ecommerce", "school", "calendar"].includes(key),
		);
	const hasAnalyticsBridges =
		selectedPlugins.includes("analytics") &&
		selectedPlugins.some((key) =>
			[
				"feature-flags",
				"form-builder",
				"newsletter",
				"calendar",
				"ecommerce",
				"school",
			].includes(key),
		);
	const hasCms = selectedPlugins.includes("cms");
	const hasBlogNewsletter =
		selectedPlugins.includes("blog") && selectedPlugins.includes("newsletter");
	const hasAiChat = selectedPlugins.includes("ai-chat");
	const hasMedia = selectedPlugins.includes("media");
	const hasFormBuilder = selectedPlugins.includes("form-builder");
	const hasBlog = selectedPlugins.includes("blog");
	const hasSearch = selectedPlugins.includes("search");
	const hasBlogSearch = hasBlog && hasSearch;
	const hasKanban = selectedPlugins.includes("kanban");
	const notificationSources = selectedPlugins.includes("notifications")
		? (
				["comments", "kanban", "calendar", "feedback", "helpdesk"] as const
			).filter((key) => selectedPlugins.includes(key))
		: [];
	const notificationHelpers = notificationSources.map((key) => ({
		key,
		helper: `create${key[0]!.toUpperCase()}${key.slice(1)}NotificationHooks`,
	}));
	const hasMediaIntegration =
		hasMedia &&
		(hasBlog ||
			hasCms ||
			hasKanban ||
			hasSchool ||
			hasFormBuilder ||
			selectedPlugins.includes("newsletter"));
	const hasComments = selectedPlugins.includes("comments");
	const hasFeedback = selectedPlugins.includes("feedback");
	const hasFeedbackKanban = hasFeedback && hasKanban;
	const hasHelpdeskCrm =
		selectedPlugins.includes("helpdesk") && selectedPlugins.includes("crm");
	const hasHelpdeskAi = selectedPlugins.includes("helpdesk") && hasAiChat;
	const hasResourceComments =
		hasComments && (hasBlog || hasKanban || hasSchool || hasFeedback);
	const hasBetterAuthUi = selectedPlugins.includes("better-auth-ui");
	const hasSitemap = hasBlog || hasCms || hasKanban;

	const backendMetas = metas.filter(
		(m) =>
			m.backendImportPath &&
			m.backendSymbol &&
			(m.key !== "ui-builder" || hasCms),
	);

	const clientMetas = metas.filter(
		(m) =>
			(m.key !== "ui-builder" || hasCms) &&
			Boolean(m.clientImportPath) &&
			Boolean(m.clientSymbol),
	);
	const backendImportLines = backendMetas
		.map((m) => `import { ${m.backendSymbol} } from "${m.backendImportPath}"`)
		.join("\n");
	const embeddedOverrides = clientMetas
		.map((m) => {
			const layoutFile = getPagesLayoutFilePath(framework);
			if (m.key === "blog") {
				return `\t\t\t\t\t${m.configKey}: {
${hasBlogSearch ? '\t\t\t\t\t\tsearch: <SearchInput sources={["blog"]} buttonText="Search Posts" placeholder="Search Blog Posts..." />,\n' : ""}${hasComments ? '\t\t\t\t\t\tpostBottomSlot: (post) => <CommentThread resourceId={post.slug} resourceType="blog-post" />,\n' : ""}${hasBlogNewsletter ? "\t\t\t\t\t\teditPostAction: NewsletterAction,\n" : ""}${
	hasMedia
		? "\t\t\t\t\t\tuploadImage: mediaOverrides.uploadFile,\n\t\t\t\t\t\timagePicker: mediaOverrides.imagePicker,\n\t\t\t\t\t\timageInputField: mediaOverrides.imageInputField,"
		: `\t\t\t\t\t\tuploadImage: async () => {
\t\t\t\t\t\t\tthrow new Error("TODO: implement blog.uploadImage override in ${layoutFile}")
\t\t\t\t\t\t},`
}
\t\t\t\t\t},`;
			}
			if (m.key === "feedback" && (hasComments || hasFeedbackKanban)) {
				return `\t\t\t\t\tfeedback: { ${hasComments ? 'postBottomSlot: (post) => <CommentThread resourceId={post.slug} resourceType="feedback-post" />, ' : ""}${hasFeedbackKanban ? "kanbanTaskSlot: (post) => <FeedbackKanbanTask post={post} />, " : ""} },`;
			}
			if (m.key === "helpdesk" && hasHelpdeskCrm) {
				return "\t\t\t\t\thelpdesk: { renderTicketSidebar: ({ ticket }) => <HelpdeskContact ticket={ticket} /> },";
			}
			if (m.key === "newsletter" && (hasBlogNewsletter || hasMedia)) {
				return `\t\t\t\t\tnewsletter: { ${hasBlogNewsletter ? "CampaignSource: BlogCampaignSource, " : ""}${hasMedia ? "uploadFile: mediaOverrides.uploadFile, imagePicker: mediaOverrides.imagePicker, imageInputField: mediaOverrides.imageInputField" : ""} },`;
			}
			if (m.key === "school" && (hasComments || hasMedia)) {
				return `\t\t\t\t\tschool: { ${hasComments ? "lessonBottomSlot: (lesson) => <SchoolLessonComments lesson={lesson} />, " : ""}${hasMedia ? "uploadFile: mediaOverrides.uploadFile, imagePicker: mediaOverrides.imagePicker, imageInputField: mediaOverrides.imageInputField" : ""} },`;
			}
			if (m.key === "form-builder" && hasMedia) {
				return "\t\t\t\t\tformBuilder: { uploadFile: mediaOverrides.uploadFile, imagePicker: mediaOverrides.filePicker, imageInputField: mediaOverrides.fileInputField },";
			}
			if (m.key === "cms" && hasMedia) {
				return `\t\t\t\t\tcms: { ${hasEcommerce ? 'fieldComponents: { "ecommerce-images": ProductImagesField }, ' : ""}uploadImage: mediaOverrides.uploadFile, imagePicker: mediaOverrides.imagePicker, imageInputField: mediaOverrides.imageInputField },`;
			}
			if (m.key === "comments" && hasResourceComments) {
				return `\t\t\t\t\tcomments: {
\t\t\t\t\t\tresourceLinks: {
${hasBlog ? '\t\t\t\t\t\t\t"blog-post": (slug) => `/pages/blog/${encodeURIComponent(slug)}`,\n' : ""}${hasKanban ? '\t\t\t\t\t\t\t"kanban-task": (id) => `/pages/kanban/${id.split("/")[0]}?task=${id.split("/")[1]}`,\n' : ""}${hasSchool ? '\t\t\t\t\t\t\t"school-lesson": (id) => `/pages/learn/~${id}`,\n' : ""}${hasFeedback ? '\t\t\t\t\t\t\t"feedback-post": (slug) => `/pages/feedback/${encodeURIComponent(slug)}`,\n' : ""}\t\t\t\t\t\t},
\t\t\t\t\t},`;
			}
			if (m.key === "kanban") {
				return `\t\t\t\t\t${m.configKey}: {
${
	hasMedia
		? "\t\t\t\t\t\tuploadImage: mediaOverrides.uploadFile,\n\t\t\t\t\t\timagePicker: mediaOverrides.imagePicker,"
		: `\t\t\t\t\t\tuploadImage: async () => {
\t\t\t\t\t\t\tthrow new Error("TODO: implement kanban.uploadImage override in ${layoutFile}")
\t\t\t\t\t\t},`
}
${hasComments ? "\t\t\t\t\t\ttaskDetailBottomSlot: (task) => <KanbanTaskComments task={task} />,\n" : ""}\t\t\t\t\t\tresolveUser: async () => null,
\t\t\t\t\t\tsearchUsers: async () => [],
\t\t\t\t\t},`;
			}
			return "";
		})
		.filter(Boolean)
		.join("\n");

	function paymentHooks(key: "ecommerce" | "school" | "calendar") {
		if (
			key === "calendar" &&
			notificationSources.includes("calendar") &&
			(hasAffiliateBridges || hasAnalyticsBridges)
		) {
			const hooks = [
				...(hasAnalyticsBridges ? ["analyticsHooks.calendar"] : []),
				...(hasAffiliateBridges ? ["affiliateHooks.calendar"] : []),
				"calendarNotificationHooks",
			];
			const calls = [
				...(hasAffiliateBridges ? ["affiliateHooks.calendar"] : []),
				...(hasAnalyticsBridges ? ["analyticsHooks.calendar"] : []),
				"calendarNotificationHooks",
			];
			const reschedule = hasAnalyticsBridges
				? ", onAfterRescheduleBooking: async (booking, previous) => { await analyticsHooks.calendar.onAfterRescheduleBooking(booking, previous); await calendarNotificationHooks.onAfterRescheduleBooking(booking) }"
				: "";
			return `hooks: { ${hooks.map((hook) => `...${hook}`).join(", ")}, onAfterConfirmBooking: async (booking, context) => { ${calls.map((hook) => `await ${hook}.onAfterConfirmBooking(booking, context)`).join("; ")} }${reschedule} }`;
		}
		if (key === "calendar" && notificationSources.includes("calendar"))
			return "hooks: calendarNotificationHooks";
		if (!hasAffiliateBridges)
			return hasAnalyticsBridges ? `hooks: analyticsHooks.${key}` : "";
		if (!hasAnalyticsBridges) return `hooks: affiliateHooks.${key}`;
		const method = {
			ecommerce: "onAfterOrderPaid",
			school: "onAfterEnroll",
			calendar: "onAfterConfirmBooking",
		}[key];
		const parameters =
			key === "school"
				? "enrollment, course, context"
				: key === "calendar"
					? "booking, context"
					: "order, context";
		const analyticsParameters =
			key === "school" ? "enrollment, course" : parameters;
		return `hooks: { ...analyticsHooks.${key}, ...affiliateHooks.${key}, ${method}: async (${parameters}) => { await affiliateHooks.${key}.${method}(${parameters}); await analyticsHooks.${key}.${method}(${analyticsParameters}) } }`;
	}

	return {
		notificationBridgeSetup: notificationHelpers
			.map(({ key, helper }) => {
				const resolver =
					key === "comments"
						? "\n\tgetParentAuthorId: async (parentId): Promise<string | null> => (await getCommentById(myStack.adapter, parentId))?.authorId ?? null,"
						: key === "feedback"
							? "\n\tgetVoterIds: (postId): Promise<string[]> => getFeedbackVoterIds(myStack.adapter, postId),"
							: key === "calendar"
								? "\n\t// TODO: Map booking.email to an application user ID; null skips attendee notifications.\n\tresolveAttendeeId: async () => null,"
								: "";
				return `const ${key}NotificationHooks = ${helper}({\n\tsendNotification: (input): Promise<unknown> => myStack.trusted.notifications.sendNotification(input),${resolver}\n})`;
			})
			.join("\n"),
		hasFeedbackKanban,
		hasHelpdeskCrm,
		hasHelpdeskAi,
		hasAnalyticsBridges,
		hasMediaIntegration,
		hasAffiliateBridges,
		hasAiChat,
		hasResourceComments,
		resourceCommentsImports: [
			hasFeedbackKanban
				? `import { FeedbackKanbanTask } from "${alias}components/feedback-kanban"`
				: "",
			hasHelpdeskCrm
				? `import { HelpdeskContact } from "${alias}components/helpdesk-contact"`
				: "",
			(hasBlog || hasFeedback) && hasComments
				? 'import { CommentThread } from "@btst/plugin-comments/client/components"'
				: "",
			hasSchool && hasComments
				? `import { SchoolLessonComments } from "${alias}components/resource-comments"`
				: "",
			hasKanban && hasComments
				? `import { KanbanTaskComments } from "${alias}components/resource-comments"`
				: "",
		]
			.filter(Boolean)
			.join("\n"),
		hasKanbanComments: hasKanban && hasComments,
		hasSchoolComments: hasSchool && hasComments,
		commentsPathImport:
			framework === "nextjs"
				? 'import { usePathname } from "next/navigation"'
				: `import { useLocation } from "${framework === "react-router" ? "react-router" : "@tanstack/react-router"}"`,
		commentsPathExpression:
			framework === "nextjs" ? "usePathname()" : "useLocation().pathname",
		hasMedia,
		hasFormBuilder,
		hasUiBuilder,
		hasJobBoard,
		hasSchool,
		hasEcommerce,
		hasBlog,
		hasBlogNewsletter,
		hasBlogSearch,
		hasSearch,
		hasCms,
		hasKanban,
		hasSitemap,
		backendImports: [
			backendImportLines,
			hasSearch && (hasBlog || hasSchool || hasEcommerce)
				? `import { ${[hasBlog ? "blogSearchProvider, type BlogSearchOperations" : "", hasSchool ? "schoolSearchProvider, type SchoolSearchOperations" : "", hasEcommerce ? "ecommerceSearchProvider, type EcommerceSearchOperations" : ""].filter(Boolean).join(", ")} } from "@btst/plugin-search/providers"`
				: "",
			notificationHelpers.length
				? `import { ${notificationHelpers.map(({ helper }) => helper).join(", ")} } from "@btst/plugin-notifications/api"`
				: "",
			notificationSources.includes("comments")
				? 'import { getCommentById } from "@btst/plugin-comments/api"'
				: "",
			notificationSources.includes("feedback")
				? 'import { getFeedbackVoterIds } from "@btst/plugin-feedback/api"'
				: "",
			hasHelpdeskAi
				? 'import type { TicketEscalationConversation } from "@btst/plugin-ai-chat/api"'
				: "",
			hasHelpdeskCrm
				? 'import type { HelpdeskTicket } from "@btst/plugin-helpdesk/types"'
				: "",
			hasAffiliateBridges
				? 'import { createAffiliateConversionHooks } from "@btst/plugin-affiliate/api"'
				: "",
			hasAnalyticsBridges
				? 'import { createAnalyticsServerHooks } from "@btst/plugin-analytics/api"'
				: "",
			hasJobBoard
				? 'import { JOB_BOARD_CONTENT_TYPE } from "@btst/plugin-job-board"'
				: "",
			hasSchool
				? 'import { SCHOOL_COURSE_CONTENT_TYPE } from "@btst/plugin-school/api"'
				: "",
			hasEcommerce
				? 'import { PRODUCT_CONTENT_TYPE } from "@btst/plugin-ecommerce/api"'
				: "",
			hasAiChat ? `import { openai } from "@ai-sdk/openai"` : "",
			hasCms ? `import { z } from "zod"` : "",
			hasMedia
				? `import { localAdapter } from "@btst/plugin-media/api/adapters/local"`
				: "",
		]
			.filter(Boolean)
			.join("\n"),
		clientImports: [
			hasBetterAuthUi
				? 'import { accountClientPlugin, authClientPlugin } from "@btst/better-auth-ui/client"'
				: "",
			clientMetas
				.map((m) => `import { ${m.clientSymbol} } from "${m.clientImportPath}"`)
				.join("\n"),
		]
			.filter(Boolean)
			.join("\n"),
		backendEntries: metas
			.map((m) => {
				if (!m.backendSymbol) {
					return "";
				}
				if (m.key === "search") {
					const providers = [
						hasBlog
							? "blogSearchProvider({ operations: (request): BlogSearchOperations => myStack.forRequest(request).operations.blog })"
							: "",
						hasSchool
							? "schoolSearchProvider({ operations: (request): SchoolSearchOperations => myStack.forRequest(request).operations.school })"
							: "",
						hasEcommerce
							? "ecommerceSearchProvider({ operations: (request): EcommerceSearchOperations => myStack.forRequest(request).operations.ecommerce })"
							: "",
					]
						.filter(Boolean)
						.join(", ");
					return `\t\tsearch: searchBackendPlugin({ providers: [${providers}] }),`;
				}
				if (m.key === "ai-chat") {
					return `${hasHelpdeskAi ? "\t\t// Saved conversation escalation requires serverAuth and authenticated chat access.\n" : ""}\t\t${m.configKey}: ${m.backendSymbol}({ model: openai("gpt-4o-mini"), access: "${hasHelpdeskAi ? "authorized" : "public"}"${hasHelpdeskAi ? ', enablePageTools: true, escalateToTicket: { getConversation: async (id, context): Promise<TicketEscalationConversation> => { if (!context.request) throw new Error("Ticket escalation requires an authenticated request"); return myStack.forRequest(context.request).operations.aiChat.getConversation({ id }) }, createTicket: async (input, context): Promise<{ id: string }> => { if (!context.request) throw new Error("Ticket escalation requires an authenticated request"); return myStack.forRequest(context.request).operations.helpdesk.createTicket(input) } }' : ""} }),`;
				}
				if (m.key === "cms") {
					const articleType = `{
				name: "Article",
				slug: "article",
				schema: z.object({
					title: z.string(),
					summary: z.string(),
					body: z.string(),
					publishedAt: z.string(),
					published: z.boolean(),
				}),
			}`;
					const contentTypes = `[${[
						articleType,
						hasUiBuilder ? "UI_BUILDER_CONTENT_TYPE" : "",
						hasJobBoard ? "JOB_BOARD_CONTENT_TYPE" : "",
						hasSchool ? "SCHOOL_COURSE_CONTENT_TYPE" : "",
						hasEcommerce ? "PRODUCT_CONTENT_TYPE" : "",
					]
						.filter(Boolean)
						.join(", ")}]`;
					return `\t\t${m.configKey}: ${m.backendSymbol}({ contentTypes: ${contentTypes} }),`;
				}
				if (m.key === "comments") {
					return `\t\t${m.configKey}: ${m.backendSymbol}({ allowPosting: false${notificationSources.includes("comments") ? ", hooks: commentsNotificationHooks" : ""} }),`;
				}
				if (m.key === "tables") {
					return `\t\t// Configure serverAuth with tablesPermissions and verified session identities.\n\t\t// Replace the denial below with project, row and field checks. See /docs/plugins/tables.\n\t\t${m.configKey}: ${m.backendSymbol}({ access: () => false }),`;
				}
				if (m.key === "helpdesk") {
					const hooks = hasHelpdeskCrm
						? `{ ${notificationSources.includes("helpdesk") ? "...helpdeskNotificationHooks, " : ""}onAfterCreateTicket: (ticket) => logHelpdeskActivity(ticket, "created"), onAfterResolveTicket: (ticket) => logHelpdeskActivity(ticket, "resolved") }`
						: notificationSources.includes("helpdesk")
							? "helpdeskNotificationHooks"
							: "";
					return `\t\t// Configure serverAuth and helpdeskPermissions for customer identity and agent access; see /docs/plugins/helpdesk.\n\t\t// Optional attachments require application-owned private storage; public Media URLs are not protected.\n\t\t${m.configKey}: ${m.backendSymbol}(${hooks ? `{ hooks: ${hooks} }` : ""}),`;
				}
				if (m.key === "crm") {
					return `\t\t// CRM operations require serverAuth and crmPermissions; see /docs/plugins/crm.\n\t\t${m.configKey}: ${m.backendSymbol}(),`;
				}
				if (m.key === "newsletter") {
					return `\t\t${m.configKey}: ${m.backendSymbol}({ ${hasAnalyticsBridges ? "hooks: analyticsHooks.newsletter, " : ""}emailAdapter: { async send() { throw new Error("Configure a newsletter email adapter before sending") } }, unsubscribeBaseURL: (process.env.BTST_SITE_URL || "http://localhost:3000") + "/api/data/newsletter" }),`;
				}
				if (m.key === "school") {
					return `\t\t// Student and instructor operations require serverAuth and schoolPermissions; see /docs/plugins/school.\n\t\t${m.configKey}: ${m.backendSymbol}(${paymentHooks("school") ? `{ ${paymentHooks("school")} }` : ""}),`;
				}
				if (m.key === "affiliate") {
					return `\t\t// Configure serverAuth with affiliatePermissions before using affiliate operations; see /docs/plugins/affiliate.\n\t\t${m.configKey}: ${m.backendSymbol}(),`;
				}
				if (m.key === "analytics") {
					return `\t\t// Allow ingestion and protect dashboard access with analyticsPermissions; see /docs/plugins/analytics.\n\t\t${m.configKey}: ${m.backendSymbol}({ sessionSecret: process.env.ANALYTICS_SESSION_SECRET }),`;
				}
				if (m.key === "feature-flags") {
					return `\t\t// Management requires serverAuth and featureFlagsPermissions; see /docs/plugins/feature-flags.\n\t\t${m.configKey}: ${m.backendSymbol}(${hasAnalyticsBridges ? "{ hooks: analyticsHooks.featureFlags }" : ""}),`;
				}
				if (m.key === "ecommerce") {
					return `\t\t// Configure a payment adapter and ecommercePermissions before accepting purchases.\n\t\t${m.configKey}: ${m.backendSymbol}({ ${paymentHooks("ecommerce") ? `${paymentHooks("ecommerce")}, ` : ""}paymentAdapter: { async createPayment() { throw new Error("Configure an e-commerce payment adapter") }, async handleWebhook() { return null } } }),`;
				}
				if (m.key === "notifications") {
					const categories = [
						'{ id: "updates", label: "Updates" }',
						...notificationSources.map(
							(key) =>
								`{ id: "${key}", label: "${key[0]!.toUpperCase()}${key.slice(1)}" }`,
						),
					].join(", ");
					return `\t\t// Configure serverAuth with notificationsPermissions and recipient-scoped rules before enabling notifications.\n\t\t${m.configKey}: ${m.backendSymbol}({ categories: [${categories}] }),`;
				}
				if (m.key === "feedback") {
					const options = [
						notificationSources.includes("feedback")
							? "hooks: feedbackNotificationHooks"
							: "",
						hasFeedbackKanban
							? "kanban: { getTask: async ({ id, boardId, request }): Promise<{ id: string } | null> => { const operations = request ? myStack.forRequest(request).operations : myStack.trusted; const board = await operations.kanban.getBoard({ id: boardId }); return board?.columns.flatMap((column) => column.tasks ?? []).find((task) => task.id === id) ?? null } }"
							: "",
					]
						.filter(Boolean)
						.join(", ");
					return `\t\t// Configure serverAuth with feedbackPermissions for submissions, votes, and administration; see /docs/plugins/feedback.\n\t\t${m.configKey}: ${m.backendSymbol}(${options ? `{ ${options} }` : ""}),`;
				}
				if (m.key === "calendar") {
					return `\t\t// Host management requires serverAuth and calendarPermissions; see /docs/plugins/calendar.\n\t\t${m.configKey}: ${m.backendSymbol}(${paymentHooks("calendar") ? `{ ${paymentHooks("calendar")} }` : ""}),`;
				}
				if (m.key === "form-builder" && hasAnalyticsBridges) {
					return `\t\t${m.configKey}: ${m.backendSymbol}({ hooks: analyticsHooks.formBuilder }),`;
				}
				if (m.key === "media") {
					return `\t\t${m.configKey}: ${m.backendSymbol}({ storageAdapter: localAdapter() }),`;
				}
				if (m.key === "kanban" && notificationSources.includes("kanban")) {
					return `\t\t${m.configKey}: ${m.backendSymbol}({ hooks: kanbanNotificationHooks }),`;
				}
				if (m.key === "ui-builder") {
					return "";
				}
				return `\t\t${m.configKey}: ${m.backendSymbol}(),`;
			})
			.filter(Boolean)
			.join("\n"),
		clientEntries: [
			hasBetterAuthUi
				? "\t\t\tauth: authClientPlugin(),\n\t\t\taccount: accountClientPlugin(),"
				: "",
			clientMetas
				.map((m) => {
					if (m.key === "search") {
						return `\t\t\tsearch: searchClientPlugin({ searchParams: options?.searchParams }),`;
					}
					if (m.key === "ai-chat") {
						return `\t\t\t${m.configKey}: ${m.clientSymbol}({ mode: "${hasHelpdeskAi ? "authenticated" : "public"}" }),`;
					}
					return `\t\t\t${m.configKey}: ${m.clientSymbol}(),`;
				})
				.join("\n"),
		]
			.filter(Boolean)
			.join("\n"),
		clientApiEndpointEntries: clientMetas
			.filter((m) => m.backendSymbol && m.key !== "ui-builder")
			.map((m) => `\t\t\t\t${m.configKey}: crossOriginApiEndpoint,`)
			.join("\n"),
		pagesLayoutOverrides: [
			hasEcommerce && !hasMedia
				? `\t\t\t\t\tcms: { fieldComponents: { "ecommerce-images": ProductImagesField } },`
				: "",
			hasBetterAuthUi
				? `\t\t\t\t\tauth: {
\t\t\t\t\t\tauthClient,
\t\t\t\t\t\tredirectTo: "/pages/account/account",
\t\t\t\t\t\tonSessionChange: () => ${
						framework === "nextjs"
							? "frameworkRouter.refresh()"
							: framework === "react-router"
								? "revalidator.revalidate()"
								: "frameworkRouter.invalidate()"
					},
\t\t\t\t\t},`
				: "",
			embeddedOverrides,
		]
			.filter(Boolean)
			.join("\n"),
		embeddedOverrides,
		hasBetterAuthUi,
	};
}

function buildAdapterTemplateContext(
	adapter: Adapter,
	stackPath: string,
	selectedPlugins: PluginKey[],
) {
	const meta = ADAPTERS.find((item) => item.key === adapter);
	if (!meta) {
		throw new Error(`Unsupported adapter: ${adapter}`);
	}
	const hasBlog = selectedPlugins.includes("blog");
	const hasFormBuilder = selectedPlugins.includes("form-builder");
	const hasMedia = selectedPlugins.includes("media");
	const hasAiChat = selectedPlugins.includes("ai-chat");
	const hasKanban = selectedPlugins.includes("kanban");
	const hasCalendar = selectedPlugins.includes("calendar");
	const hasHelpdesk = selectedPlugins.includes("helpdesk");
	const hasFeedback = selectedPlugins.includes("feedback");
	const hasAffiliate = selectedPlugins.includes("affiliate");
	const hasSchool = selectedPlugins.includes("school");
	const hasEcommerce = selectedPlugins.includes("ecommerce");
	const needsIsolatedTransactions =
		hasBlog ||
		hasFormBuilder ||
		hasMedia ||
		hasAiChat ||
		hasKanban ||
		hasCalendar ||
		hasHelpdesk ||
		hasFeedback ||
		hasSchool ||
		hasEcommerce ||
		hasAffiliate;

	if (
		(hasBlog && adapter === "mongodb") ||
		(hasFeedback && (adapter === "memory" || adapter === "mongodb")) ||
		(hasFormBuilder && (adapter === "memory" || adapter === "mongodb")) ||
		(hasHelpdesk && adapter === "mongodb") ||
		(hasMedia && adapter === "mongodb") ||
		(hasAffiliate && (adapter === "memory" || adapter === "mongodb"))
	) {
		const plugins = [
			hasBlog && adapter === "mongodb" ? "Blog" : "",
			hasFeedback ? "Feedback" : "",
			hasHelpdesk ? "Helpdesk" : "",
			hasFormBuilder ? "Form Builder" : "",
			hasMedia ? "Media" : "",
			hasAffiliate ? "Affiliate" : "",
		]
			.filter(Boolean)
			.join(" and ");
		const verb =
			[
				hasBlog && adapter === "mongodb",
				hasFeedback,
				hasHelpdesk,
				hasFormBuilder,
				hasMedia,
				hasAffiliate,
			].filter(Boolean).length > 1
				? "require"
				: "requires";
		throw new Error(
			`${plugins} ${verb} an adapter with isolated transaction support; ${adapter} is not supported by the generated configuration. Choose prisma, drizzle, or kysely.`,
		);
	}

	if (adapter === "memory") {
		return {
			adapterImport: `import { createMemoryAdapter } from "${meta.packageName}"`,
			adapterSetup: "",
			adapterStackLine: "adapter: (db) => createMemoryAdapter(db)({}),",
		};
	}

	if (adapter === "prisma") {
		const depth = stackPath.split("/").length - 1;
		const prismaClientPath = `${"../".repeat(depth)}generated/prisma/client`;
		return {
			adapterImport: `import { createPrismaAdapter } from "${meta.packageName}"
import { PrismaClient } from "${prismaClientPath}"
import { PrismaPg } from "@prisma/adapter-pg"`,
			adapterSetup: `const pgAdapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! })
const prisma = new PrismaClient({ adapter: pgAdapter })

const provider = (process.env.BTST_PRISMA_PROVIDER ?? "postgresql") as "postgresql" | "sqlite" | "cockroachdb" | "mysql" | "sqlserver" | "mongodb"
`,
			adapterStackLine: `adapter: (db) => createPrismaAdapter(prisma, db, { provider${needsIsolatedTransactions ? ", transaction: true" : ""} })({}),`,
		};
	}

	if (adapter === "drizzle") {
		return {
			adapterImport: `import { createDrizzleAdapter } from "${meta.packageName}"`,
			adapterSetup: `// TODO: wire your Drizzle DB instance (drizzleDb)
const drizzleDb = {} as never
const drizzleProvider = (process.env.BTST_DRIZZLE_PROVIDER ?? "pg") as "pg" | "mysql" | "sqlite"
`,
			adapterStackLine: `adapter: (db) => createDrizzleAdapter(drizzleDb, db, { provider: drizzleProvider${needsIsolatedTransactions ? ", transaction: true" : ""} })({}),`,
		};
	}

	if (adapter === "kysely") {
		return {
			adapterImport: `import { createKyselyAdapter } from "${meta.packageName}"`,
			adapterSetup:
				"// TODO: wire your Kysely DB instance (kyselyDb)\nconst kyselyDb = {} as never\n",
			adapterStackLine: `adapter: (db) => createKyselyAdapter(kyselyDb, db, {${needsIsolatedTransactions ? " transaction: true " : ""}})({}),`,
		};
	}

	return {
		adapterImport: `import { createMongodbAdapter } from "${meta.packageName}"`,
		adapterSetup:
			"// TODO: wire your MongoDB database instance (mongoDb)\nconst mongoDb = {} as never\n",
		adapterStackLine: "adapter: (db) => createMongodbAdapter(mongoDb, db, {}),",
	};
}

export async function buildScaffoldPlan(
	input: BuildScaffoldPlanInput,
): Promise<ScaffoldPlan> {
	const frameworkPaths = getFrameworkPaths(input.framework, input.cssFile);
	const pluginContext = buildPluginTemplateContext(
		input.plugins,
		input.framework,
		input.alias,
	);
	const adapterContext = buildAdapterTemplateContext(
		input.adapter,
		frameworkPaths.stackPath,
		input.plugins,
	);

	const sharedContext = {
		alias: input.alias,
		hasTailwindTurbopack: input.hasTailwindTurbopack,
		browserApiURLExpression: getBrowserApiURLExpression(input.framework),
		browserSiteURLExpression: getBrowserSiteURLExpression(input.framework),
		migrationBrowserBaseURLExpression: getMigrationBrowserBaseURLExpression(
			input.framework,
		),
		migrationServerBaseURLExpression: getMigrationServerBaseURLExpression(
			input.framework,
		),
		migrationBaseURLVar: getMigrationBaseURLVar(input.framework),
		publicApiURLVar: getPublicApiURLVar(input.framework),
		publicSiteURLVar: getPublicSiteURLVar(input.framework),
		useGlobalSingleton:
			input.framework === "nextjs" && input.adapter === "memory",
		...pluginContext,
		...adapterContext,
	};

	const files: FileWritePlanItem[] = [
		{
			path: frameworkPaths.stackPath,
			content: await renderTemplate("shared/lib/stack.ts.hbs", sharedContext),
			description: "BTST backend stack configuration",
		},
		...(input.adapter === "prisma"
			? [
					{
						path: "prisma/schema.prisma",
						content: `generator client {\n  provider = "prisma-client"\n  output   = "../generated/prisma"\n}\n\ndatasource db {\n  provider = "postgresql"\n}\n`,
						description: "Prisma schema with explicit client output path",
					},
					{
						path: "prisma.config.ts",
						content: `import { defineConfig } from 'prisma/config'\n\nexport default defineConfig({\n  schema: 'prisma/schema.prisma',\n  datasource: {\n    url: process.env.DATABASE_URL ?? '',\n  },\n})\n`,
						description: "Prisma configuration file",
					},
				]
			: []),
		{
			path: frameworkPaths.stackClientPath,
			content: await renderTemplate(
				"shared/lib/stack-client.tsx.hbs",
				sharedContext,
			),
			description: "BTST client stack configuration",
		},
		...(pluginContext.hasBetterAuthUi
			? [
					{
						path: frameworkPaths.authClientPath,
						content: await renderTemplate(
							"shared/lib/auth-client.ts.hbs",
							sharedContext,
						),
						description: "Better Auth browser client for an existing endpoint",
					},
				]
			: []),
		{
			path: frameworkPaths.stackClientServerPath,
			content: await renderTemplate(
				"shared/lib/stack-client.server.ts.hbs",
				sharedContext,
			),
			description: "BTST credentialed request stack configuration",
		},
		...(frameworkPaths.stackClientOriginsPath
			? [
					{
						path: frameworkPaths.stackClientOriginsPath,
						content: await renderTemplate(
							"tanstack/stack-client.origins.ts.hbs",
							sharedContext,
						),
						description: "BTST trusted client origin server function",
					},
				]
			: []),
		{
			path: frameworkPaths.queryClientPath,
			content: await renderTemplate(
				"shared/lib/query-client.ts.hbs",
				sharedContext,
			),
			description: "React Query client utility",
		},
		{
			path: frameworkPaths.apiRoutePath,
			content: await renderTemplate(
				`${input.framework}/api-route.ts.hbs`,
				sharedContext,
			),
			description: "BTST API route",
		},
		{
			path: frameworkPaths.pageRoutePath,
			content: await renderTemplate(
				`${input.framework}/pages-route.tsx.hbs`,
				sharedContext,
			),
			description: "BTST pages catch-all route",
		},
	];

	if (frameworkPaths.pagesLayoutPath) {
		files.push({
			path: frameworkPaths.pagesLayoutPath,
			content: await renderTemplate(
				`${input.framework}/pages-layout.tsx.hbs`,
				sharedContext,
			),
			description: "BTST pages layout wrapper",
		});
	}

	if (frameworkPaths.pagesStaticLayoutPath) {
		files.push({
			path: frameworkPaths.pagesStaticLayoutPath,
			content: await renderTemplate(
				"nextjs/pages-static-layout.tsx.hbs",
				sharedContext,
			),
			description: "BTST static pages layout wrapper",
		});
	}

	if (frameworkPaths.pagesClientLayoutPath) {
		files.push({
			path: frameworkPaths.pagesClientLayoutPath,
			content: await renderTemplate(
				"nextjs/pages-client-layout.tsx.hbs",
				sharedContext,
			),
			description: "BTST pages client provider",
		});
	}

	// ── Derived paths ─────────────────────────────────────────────────────────
	const prefix =
		input.framework === "nextjs" && input.cssFile.startsWith("src/")
			? "src/"
			: "";
	const componentDir =
		input.framework === "react-router"
			? "app/components/"
			: input.framework === "tanstack"
				? "src/components/"
				: `${prefix}components/`;

	if (pluginContext.hasFeedbackKanban) {
		files.push({
			path: `${componentDir}feedback-kanban.tsx`,
			content: await renderTemplate(
				"shared/components/feedback-kanban.tsx.hbs",
				sharedContext,
			),
			description: "Optional Feedback to Kanban task integration",
		});
	}
	if (pluginContext.hasHelpdeskCrm) {
		files.push({
			path: `${componentDir}helpdesk-contact.tsx`,
			content: await renderTemplate(
				"shared/components/helpdesk-contact.tsx.hbs",
				sharedContext,
			),
			description: "Optional Helpdesk CRM contact summary",
		});
	}
	if (pluginContext.hasSchoolComments || pluginContext.hasKanbanComments) {
		files.push({
			path: `${componentDir}resource-comments.tsx`,
			content: await renderTemplate(
				"shared/components/resource-comments.tsx.hbs",
				sharedContext,
			),
			description: "Comment threads with resource navigation context",
		});
	}
	if (pluginContext.hasMediaIntegration) {
		files.push({
			path: `${componentDir}media-overrides.tsx`,
			content: await renderTemplate(
				"shared/components/media-overrides.tsx.hbs",
				sharedContext,
			),
			description: "Optional Media picker and upload integrations",
		});
	}

	// ── Navbar + mode toggle (always, all frameworks) ─────────────────────────
	files.push({
		path: `${componentDir}navbar.tsx`,
		content: await renderTemplate(
			`${input.framework}/components/navbar.tsx.hbs`,
			sharedContext,
		),
		description: "App navbar component",
	});
	files.push({
		path: `${componentDir}mode-toggle.tsx`,
		content: await renderTemplate(
			"shared/components/mode-toggle.tsx.hbs",
			sharedContext,
		),
		description: "Dark mode toggle component",
	});

	// ── Sitemap (blog / cms / kanban) ─────────────────────────────────────────
	if (pluginContext.hasSitemap) {
		const sitemapPath =
			input.framework === "react-router"
				? "app/routes/sitemap.xml.ts"
				: input.framework === "tanstack"
					? "src/routes/sitemap[.]xml.ts"
					: `${prefix}app/sitemap.ts`;
		const sitemapTemplate =
			input.framework === "nextjs"
				? "nextjs/sitemap.ts.hbs"
				: `${input.framework}/sitemap.xml.ts.hbs`;
		files.push({
			path: sitemapPath,
			content: await renderTemplate(sitemapTemplate, sharedContext),
			description: "Sitemap route",
		});
	}

	// ── Next.js config (ai-chat / media) ─────────────────────────────────────
	if (
		input.framework === "nextjs" &&
		(pluginContext.hasAiChat || pluginContext.hasMedia)
	) {
		files.push({
			path: "next.config.ts",
			content: await renderTemplate("nextjs/next-config.ts.hbs", sharedContext),
			description: "Next.js configuration with BTST-required fields",
		});
	}

	// ── SSG pages (Next.js only) ──────────────────────────────────────────────
	if (input.framework === "nextjs") {
		if (pluginContext.hasJobBoard) {
			files.push({
				path: `${prefix}app/(static)/pages/ssg-jobs/page.tsx`,
				content: await renderTemplate(
					"nextjs/ssg-jobs-list.tsx.hbs",
					sharedContext,
				),
				description: "CMS-backed static job listing with revalidation",
			});
			files.push({
				path: `${prefix}app/(static)/pages/ssg-jobs/[slug]/page.tsx`,
				content: await renderTemplate(
					"nextjs/ssg-jobs-detail.tsx.hbs",
					sharedContext,
				),
				description: "CMS-backed static job detail with revalidation",
			});
		}
		if (pluginContext.hasBlog) {
			files.push({
				path: `${prefix}app/(static)/pages/ssg-blog/page.tsx`,
				content: await renderTemplate(
					"nextjs/ssg-blog-list.tsx.hbs",
					sharedContext,
				),
				description: "SSG Blog list page",
			});
			files.push({
				path: `${prefix}app/(static)/pages/ssg-blog/[slug]/page.tsx`,
				content: await renderTemplate(
					"nextjs/ssg-blog-post.tsx.hbs",
					sharedContext,
				),
				description: "SSG Blog post page",
			});
		}
		if (pluginContext.hasCms) {
			files.push({
				path: `${prefix}app/(static)/pages/ssg-cms/[typeSlug]/page.tsx`,
				content: await renderTemplate("nextjs/ssg-cms.tsx.hbs", sharedContext),
				description: "Legacy CMS URL redirect to request-authorized page",
			});
		}
		if (pluginContext.hasFormBuilder) {
			files.push({
				path: `${prefix}app/(static)/pages/ssg-forms/page.tsx`,
				content: await renderTemplate(
					"nextjs/ssg-forms.tsx.hbs",
					sharedContext,
				),
				description: "Legacy Forms URL redirect to request-authorized page",
			});
		}
		if (pluginContext.hasKanban) {
			files.push({
				path: `${prefix}app/(static)/pages/ssg-kanban/page.tsx`,
				content: await renderTemplate(
					"nextjs/ssg-kanban.tsx.hbs",
					sharedContext,
				),
				description: "Legacy Kanban URL redirect to request-authorized page",
			});
		}
	}

	// ── Public chat page (ai-chat, all frameworks) ────────────────────────────
	if (pluginContext.hasAiChat) {
		if (input.framework === "nextjs") {
			files.push({
				path: `${prefix}app/public-chat/page.tsx`,
				content: await renderTemplate(
					"nextjs/public-chat-page.tsx.hbs",
					sharedContext,
				),
				description: "Public AI chat page",
			});
			files.push({
				path: `${prefix}app/public-chat/client.tsx`,
				content: await renderTemplate(
					"nextjs/public-chat-client.tsx.hbs",
					sharedContext,
				),
				description: "Public AI chat client component",
			});
		} else if (input.framework === "react-router") {
			files.push({
				path: "app/routes/public-chat.tsx",
				content: await renderTemplate(
					"react-router/public-chat-route.tsx.hbs",
					sharedContext,
				),
				description: "Public AI chat route",
			});
		} else {
			files.push({
				path: "src/routes/public-chat.tsx",
				content: await renderTemplate(
					"tanstack/public-chat-route.tsx.hbs",
					sharedContext,
				),
				description: "Public AI chat route",
			});
		}
	}

	// ── Form demo page (form-builder, all frameworks) ─────────────────────────
	if (pluginContext.hasFormBuilder) {
		if (input.framework === "nextjs") {
			files.push({
				path: `${prefix}app/form-demo/[slug]/page.tsx`,
				content: await renderTemplate(
					"nextjs/form-demo-page.tsx.hbs",
					sharedContext,
				),
				description: "Public form demo page",
			});
			files.push({
				path: `${prefix}app/form-demo/[slug]/client.tsx`,
				content: await renderTemplate(
					"nextjs/form-demo-client.tsx.hbs",
					sharedContext,
				),
				description: "Public form demo client component",
			});
		} else if (input.framework === "react-router") {
			files.push({
				path: "app/routes/form-demo.tsx",
				content: await renderTemplate(
					"react-router/form-demo-route.tsx.hbs",
					sharedContext,
				),
				description: "Public form demo route",
			});
		} else {
			files.push({
				path: "src/routes/form-demo.$slug.tsx",
				content: await renderTemplate(
					"tanstack/form-demo-route.tsx.hbs",
					sharedContext,
				),
				description: "Public form demo route",
			});
		}
	}

	// ── Preview page / UI builder renderer (ui-builder, all frameworks) ───────
	if (pluginContext.hasUiBuilder) {
		if (input.framework === "nextjs") {
			files.push({
				path: `${prefix}app/preview/[slug]/page.tsx`,
				content: await renderTemplate(
					"nextjs/preview-page.tsx.hbs",
					sharedContext,
				),
				description: "UI Builder public page renderer (server wrapper)",
			});
			files.push({
				path: `${prefix}app/preview/[slug]/client.tsx`,
				content: await renderTemplate(
					"nextjs/preview-client.tsx.hbs",
					sharedContext,
				),
				description: "UI Builder public page renderer (client component)",
			});
		} else if (input.framework === "react-router") {
			files.push({
				path: "app/routes/preview.tsx",
				content: await renderTemplate(
					"react-router/preview-route.tsx.hbs",
					sharedContext,
				),
				description: "UI Builder public page renderer route",
			});
		} else {
			files.push({
				path: "src/routes/preview.$slug.tsx",
				content: await renderTemplate(
					"tanstack/preview-route.tsx.hbs",
					sharedContext,
				),
				description: "UI Builder public page renderer route",
			});
		}
	}

	const cssImports = PLUGINS.filter((p) => input.plugins.includes(p.key))
		.map((p) => p.cssImport)
		.filter((c): c is string => Boolean(c));

	const extraPackages = Array.from(
		new Set(
			PLUGINS.filter((p) => input.plugins.includes(p.key)).flatMap((p) => [
				...(p.packageName ? [p.packageName] : []),
				...(p.extraPackages ?? []),
			]),
		),
	);
	const extraPackageVersions = Object.fromEntries(
		PLUGINS.filter((plugin) => input.plugins.includes(plugin.key)).flatMap(
			(plugin) =>
				[
					...(plugin.packageName
						? [
								`${plugin.packageName}@${TESTED_INSTALLATION_SET[plugin.packageName]}`,
							]
						: []),
					...(plugin.extraInstallSpecs ?? []),
				].map((spec) => {
					const versionSeparator = spec.lastIndexOf("@");
					return [
						spec.slice(0, versionSeparator),
						spec.slice(versionSeparator + 1),
					];
				}),
		),
	);

	return {
		files,
		layoutPatchTarget: frameworkPaths.layoutPatchTarget,
		cssPatchTarget: input.cssFile,
		pagesLayoutPath: frameworkPaths.pagesLayoutPath,
		cssImports,
		extraPackages,
		extraPackageVersions,
	};
}
