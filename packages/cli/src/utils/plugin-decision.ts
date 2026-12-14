import type { PluginKey } from "../types";

/** Registration boundary of an installable BTST plugin. */
type PluginTopology = "Full-stack" | "Backend-only" | "Client-only";

/** Optional relationship to another BTST plugin or external system. */
type PluginRelationship = "Companion" | "Dependent";

/** Evidence-based release status shown on evaluator surfaces. */
type PluginReleaseStatus = "Stable" | "Preview";

/** Framework integrations covered by the maintained v3 integration paths. */
type MaintainedFramework =
	| "Next.js 15+ App Router"
	| "React Router v7"
	| "TanStack Start";

/**
 * Versioned technical facts used to evaluate an installable BTST plugin.
 * Audience copy, workflow wording, calls to action, and visual presentation are
 * owned by the surface that renders these facts.
 */
export interface PluginDecisionMeta {
	/** Boundary relative to the registered BTST backend and client stacks. */
	topology: PluginTopology;
	/** Relationship to another plugin or external system, when one exists. */
	relationship?: PluginRelationship;
	/** Evidence-based support status for the released plugin. */
	releaseStatus: PluginReleaseStatus;
	/** Concrete runtime, data, route, or UI capabilities shipped by BTST. */
	supplies: readonly string[];
	/** Application-specific infrastructure or policy the adopter provides. */
	adopterSupplies: readonly string[];
	/** Required BTST, database, or runtime dependencies. */
	dependencies: readonly string[];
	/** External services contacted by the plugin, including optional services. */
	externalServices: readonly string[];
	/** Maintained framework integration paths for this plugin. */
	supportedFrameworks: readonly MaintainedFramework[];
	/** Canonical documentation identifier. */
	docsPath: `/plugins/${string}`;
	/** Canonical working demo identifier, when one exists. */
	demoPath?: `https://${string}`;
	/** Canonical public source identifier. */
	sourcePath: `https://github.com/better-stack-ai/${string}`;
}

const MAINTAINED_FRAMEWORKS = [
	"Next.js 15+ App Router",
	"React Router v7",
	"TanStack Start",
] as const satisfies readonly MaintainedFramework[];

export const PLUGIN_DECISIONS = {
	search: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Request-authorized discovery across explicitly registered providers",
			"SSR-aware search results and an embeddable source-scoped dialog",
			"Optional Blog, CMS, School, Ecommerce, and application providers",
		],
		adopterSupplies: [
			"Source providers and their authorization policy",
			"The application shell and deployment",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/search",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-search/src",
	},
	notifications: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"An in-app notification inbox with unread counts and an embeddable NotificationBell",
			"Per-category in-app and email delivery preferences",
			"Authorized notification operations and SSR-aware inbox and preference routes",
		],
		adopterSupplies: [
			"A BTST database adapter",
			"Authenticated recipient identities and notification permission rules",
			"Notification categories and server-side producers",
			"An email delivery callback when email is enabled",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/notifications",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-notifications/src",
	},
	blog: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Post and tag data models with typed CRUD APIs and lifecycle hooks",
			"SSR-aware list, draft, editor, tag, and post routes",
			"Published-page metadata and sitemap entries",
			"Customizable Blog pages, hooks, and editor UI",
		],
		adopterSupplies: [
			"A BTST database adapter",
			"An image upload implementation when editor uploads are enabled",
			"An authorization policy when protected authoring operations are enabled",
			"The application shell, public origin, and deployment",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/blog",
		demoPath: "https://www.better-stack.ai/p/blog",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-blog",
	},
	"ai-chat": {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Streaming chat APIs with typed tool, attachment, and lifecycle boundaries",
			"Conversation and message models for authenticated history",
			"SSR-aware conversation list and chat routes",
			"Customizable chat pages, hooks, and prompt UI",
		],
		adopterSupplies: [
			"An AI SDK model provider, credentials, usage policy, and provider billing",
			"A database adapter with isolated transactions for authenticated history",
			"Authorization rules for authenticated access, tools, and attachments",
			"An upload implementation when file attachments are enabled",
		],
		dependencies: [
			"An AI SDK language model",
			"A database adapter with isolated transaction support for authenticated persistence",
		],
		externalServices: [
			"The adopter-selected AI model provider receives prompts and generates responses",
		],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/ai-chat",
		demoPath:
			"https://www.better-stack.ai/playground?plugins=ai-chat&view=preview",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-ai-chat",
	},
	cms: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Content-type and content-item data models with typed CRUD APIs and lifecycle hooks",
			"Admin routes for content-type lists, entries, creation, and editing",
			"Schema-driven forms generated from adopter-defined Zod content types",
			"Client hooks plus customizable and ejectable admin pages",
		],
		adopterSupplies: [
			"Code-defined Zod content types and application-owned public rendering",
			"A BTST database adapter",
			"An image upload implementation when file fields are enabled",
			"Authorization rules when content operations are protected",
		],
		dependencies: ["A BTST database adapter", "Code-defined Zod content types"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/cms",
		demoPath: "https://www.better-stack.ai/playground?plugins=cms&view=preview",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-cms",
	},
	"form-builder": {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Drag-and-drop editor with live preview and JSON Schema output",
			"Form and submission data models with typed APIs and lifecycle hooks",
			"Admin routes for forms, editing, and submission review",
			"A FormRenderer component for adopter-owned public routes",
		],
		adopterSupplies: [
			"A database adapter with isolated transaction support",
			"The public application route that mounts FormRenderer",
			"Authorization rules for admin operations when authorization is enabled",
			"An explicit public-access or permission policy for form reads and submissions when authorization is enabled",
		],
		dependencies: ["A database adapter with isolated transaction support"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/form-builder",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-form-builder",
	},
	"ui-builder": {
		topology: "Client-only",
		relationship: "Dependent",
		releaseStatus: "Preview",
		supplies: [
			"Visual page-list, creation, and editing routes",
			"A component registry, layer editor, variables, and reusable block support",
			"A PageRenderer for application-owned public routes",
			"A CMS content-type declaration for storing page layers and status",
		],
		adopterSupplies: [
			"The components and blocks editors may place on a page",
			"A public route that loads CMS page data and mounts PageRenderer",
			"CMS authorization rules for page records",
			"The application shell and deployment",
		],
		dependencies: ["The CMS plugin, added automatically by the CLI"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/ui-builder",
		demoPath:
			"https://www.better-stack.ai/playground?plugins=ui-builder&view=preview",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-ui-builder",
	},
	"job-board": {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"CMS-managed job postings with draft, published, archived, and closing-date behavior",
			"Public listings, department pages, job details, and department, location, and employment filters",
			"Optional Form Builder applications, JobPosting structured data, and static generation helpers",
		],
		adopterSupplies: [
			"The CMS plugin with JOB_BOARD_CONTENT_TYPE registered",
			"An authorization policy that protects CMS job management",
			"Company details and job content",
			"The Form Builder plugin when application forms are linked",
		],
		dependencies: ["CMS plugin"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/job-board",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-job-board/src",
	},
	kanban: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Board, column, task, and assignee data models with typed APIs and lifecycle hooks",
			"SSR-aware board list, creation, and detail routes",
			"Drag-and-drop column and task workflows with priority and assignee UI",
			"Customizable hooks and ejectable Kanban pages",
		],
		adopterSupplies: [
			"A database adapter with isolated transaction support for persistent writes",
			"Authorization rules plus user search and identity resolution when assignees are enabled",
			"Product-specific workflow rules through configuration and lifecycle hooks",
			"The application shell and deployment",
		],
		dependencies: ["A database adapter with isolated transaction support"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/kanban",
		demoPath:
			"https://www.better-stack.ai/playground?plugins=kanban&view=preview",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-kanban/src",
	},
	crm: {
		topology: "Full-stack",
		relationship: "Dependent",
		releaseStatus: "Preview",
		supplies: [
			"Contact and company records, custom fields, tags, and activity timelines",
			"Deal pipelines backed by Kanban boards, columns, and cards",
			"Follow-up reminder hooks, Form Builder lead capture, and AI page tools",
		],
		adopterSupplies: [
			"A database adapter with isolated transaction support and the Kanban plugin",
			"Authenticated identities and CRM authorization rules",
			"A reminder delivery hook and recurring job when reminders are enabled",
			"Form Builder and AI Chat registration when those integrations are used",
		],
		dependencies: ["Kanban plugin", "A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/crm",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-crm",
	},
	newsletter: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Subscriber lists, tags, CSV import and export",
			"Campaign authoring, scheduling, test sends, and blog integration",
			"Token-protected opt-in, unsubscribe, open and click tracking",
		],
		adopterSupplies: [
			"An email adapter and provider credentials",
			"A public origin for email links",
			"Newsletter authorization rules",
			"A recurring server job to dispatch scheduled campaigns",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: ["The adopter-selected email provider sends messages"],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/newsletter",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-newsletter",
	},
	school: {
		topology: "Full-stack",
		relationship: "Dependent",
		releaseStatus: "Preview",
		supplies: [
			"A CMS-backed course catalog, lesson player, and instructor dashboard",
			"Enrollment, progress, scored quizzes, and certificate verification",
			"Student course portal and lifecycle hooks for payments and certificates",
		],
		adopterSupplies: [
			"A database adapter, CMS registration, and application identity and authorization rules",
			"Hosted lesson videos and resources",
			"Payment verification for paid enrollment and optional certificate generation",
		],
		dependencies: [
			"The CMS plugin with SCHOOL_COURSE_CONTENT_TYPE",
			"A BTST database adapter",
		],
		externalServices: [
			"Optional adopter-owned payment, video, and certificate services",
		],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/school",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-school/src",
	},
	affiliate: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Affiliate applications, approvals, and partner dashboards",
			"Referral attribution, commission rules, and conversion capture",
			"Manual payout batches, history, and accounting CSV export",
		],
		adopterSupplies: [
			"A BTST database adapter with isolated transaction support",
			"Authenticated affiliate identities and administrator authorization rules",
			"Trusted checkout events and manual payment processing",
		],
		dependencies: ["A BTST database adapter with isolated transaction support"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/affiliate",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-affiliate",
	},
	analytics: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"First-party page view and custom event ingestion without cookies",
			"Traffic dashboard, date filters, real-time visitors, and CSV export",
			"Aggregation operations and configurable event retention",
		],
		adopterSupplies: [
			"A BTST database adapter and dashboard authorization rules",
			"A session secret shared across server instances",
			"A scheduled cleanup job for retention when traffic is inactive",
			"Application privacy policy and appropriate custom event properties",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/analytics",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-analytics/src",
	},
	ecommerce: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"CMS-backed catalog with variants, inventory, and image galleries",
			"Persistent cart, checkout handoff, signed payment webhooks, and order management",
		],
		adopterSupplies: [
			"A BTST database adapter with isolated transactions",
			"Payment provider credentials and webhook registration",
			"Customer identity and administrator authorization rules",
		],
		dependencies: [
			"CMS plugin",
			"A BTST database adapter with isolated transactions",
		],
		externalServices: ["A payment provider such as Stripe or Lemon Squeezy"],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/ecommerce",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-ecommerce",
	},
	"feature-flags": {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Boolean flags, deterministic percentage rollouts, and user segment targeting",
			"Flag management pages, React evaluation hooks, and server operations",
			"A configurable definition cache and bounded ephemeral evaluation logs",
		],
		adopterSupplies: [
			"A BTST database adapter and administrator authorization rules",
			"Evaluation context and a stable user or session identifier for rollouts",
			"Application rendering for enabled and disabled feature variants",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/feature-flags",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-feature-flags/src",
	},
	feedback: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Feature requests with category and status filters and one vote per user and post",
			"A public Planned, In Progress, and Shipped roadmap",
			"A release changelog linked to shipped requests",
			"SSR-aware routes, authorization operations, hooks, and ejectable pages",
		],
		adopterSupplies: [
			"A BTST database adapter with isolated transaction support",
			"Authenticated user identities and administrator authorization rules",
			"The application shell and deployment",
		],
		dependencies: ["A BTST database adapter with isolated transaction support"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/feedback",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-feedback",
	},
	calendar: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Individual and group bookings with configurable duration and capacity",
			"Weekly availability, date overrides, timezone-aware slots, and booking limits",
			"Public booking and cancellation pages plus event type and booking management",
			"Confirmation, cancellation, and application-triggered reminder hooks",
		],
		adopterSupplies: [
			"A BTST database adapter with isolated transaction support",
			"Host identities and authorization rules for management operations",
			"Email delivery and a scheduler when reminders are needed",
			"The application shell and deployment",
		],
		dependencies: ["A BTST database adapter with isolated transaction support"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/calendar",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-calendar/src",
	},
	helpdesk: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Customer ticket portal and agent inbox with status, priority, and assignee controls",
			"Agent-only internal notes, canned replies, and per-priority SLA targets",
			"Typed APIs, SSR-aware pages, React hooks, and ejectable page components",
		],
		adopterSupplies: [
			"A BTST database adapter",
			"Authoritative customer identities and authorization rules for support agents",
			"SLA targets and any email or notification delivery",
			"The application shell and deployment",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/helpdesk",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-helpdesk/src",
	},
	comments: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Threaded comment and reaction data models with typed APIs and lifecycle hooks",
			"Embeddable CommentThread and CommentCount components",
			"A moderation route for pending, approved, and spam comments",
			"Customizable hooks and ejectable moderation UI",
		],
		adopterSupplies: [
			"A BTST database adapter",
			"The resource type and identifier that each thread belongs to",
			"Authorization rules and authoritative request identity when access is protected",
			"A user resolver when author names and avatars should be displayed",
		],
		dependencies: ["A BTST database adapter", "An adopter-owned host resource"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/comments",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-comments/src",
	},
	media: {
		topology: "Full-stack",
		releaseStatus: "Preview",
		supplies: [
			"Asset and folder data models with typed upload, registration, and library APIs",
			"An SSR-aware media-library route with search, folders, and asset actions",
			"Embeddable MediaPicker and ImageInputField components",
			"Local, S3-compatible, and Vercel Blob storage adapter implementations",
		],
		adopterSupplies: [
			"A database adapter with isolated transaction support for persistent writes",
			"A configured storage adapter and its credentials or local upload directory",
			"Allowed MIME types, size limits, URL prefixes, and authorization policy",
			"The application routes and fields that embed the picker or image input",
		],
		dependencies: [
			"An isolating Prisma, Drizzle, or Kysely database adapter for persistent writes",
			"A configured media storage adapter",
		],
		externalServices: [
			"Optional S3-compatible storage or Vercel Blob when the adopter selects those adapters",
		],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/media",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-media/src",
	},
	"route-docs": {
		topology: "Client-only",
		releaseStatus: "Preview",
		supplies: [
			"A generated route-reference page for registered BTST client plugins",
			"Route paths, path and query parameters, sitemap entries, and plugin context",
			"Parameter-aware navigation to routes in the adopter's application",
			"An ejectable Route Docs page over the packaged introspection runtime",
		],
		adopterSupplies: [
			"Registered BTST client plugins whose routes can be inspected",
			"A deployment-level access boundary when route details should be private",
			"Concrete parameter values before navigating to a dynamic route",
			"The application shell and resolved site location",
		],
		dependencies: ["Registered BTST client routes to inspect"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/route-docs",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-route-docs/src",
	},
	"open-api": {
		topology: "Backend-only",
		releaseStatus: "Preview",
		supplies: [
			"Deterministic OpenAPI 3.1 generation from registered route metadata and Zod inputs",
			"A JSON schema endpoint at the configured API base path plus the fixed /open-api/schema suffix",
			"An optional Scalar HTML reference endpoint with theme and CSP nonce options",
			"Public or permission-ID access metadata for documented operations",
		],
		adopterSupplies: [
			"A registered BTST backend stack whose routes can be inspected",
			"A configured API base path; the schema suffix remains /open-api/schema",
			"Optional overrides for the API title, version, and reference path; defaults are BTST API, 1.0.0, and /reference",
			"A framework-level access policy if the documentation must be private",
		],
		dependencies: ["A registered BTST backend stack to inspect"],
		externalServices: [
			"The optional Scalar reference loads @scalar/api-reference from jsDelivr",
		],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/open-api",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-open-api/src",
	},
	tables: {
		topology: "Backend-only",
		releaseStatus: "Preview",
		supplies: [
			"Project-specific table definitions and record operations over HTTP and request-scoped server calls",
			"Filtering, sorting, grouping, totals and references within a project",
			"Row and field restrictions enforced before returning results and accepting writes",
		],
		adopterSupplies: [
			"Server-side identity verification and authorization rules for tablesPermissions",
			"An access policy for each project, table and action",
			"Database migrations and a user interface if needed",
		],
		dependencies: ["A BTST database adapter"],
		externalServices: [],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/tables",
		sourcePath:
			"https://github.com/better-stack-ai/better-stack/tree/main/packages/plugin-tables/src",
	},
	"better-auth-ui": {
		topology: "Client-only",
		relationship: "Companion",
		releaseStatus: "Preview",
		supplies: [
			"Auth and account route definitions backed by @btst/better-auth-ui",
			"Sign-in, sign-up, recovery, account, security, and settings UI",
			"A CLI scaffold that creates one browser client for the existing auth endpoint",
			"Framework-native session refresh wiring for the maintained integration paths",
		],
		adopterSupplies: [
			"An existing Better Auth server, schema, migrations, providers, and secrets",
			"A Better Auth browser client configured for the adopter-owned endpoint",
			"Any optional Better Auth server and client plugins used by the application",
			"Deployment, session policy, and separate BTST authorization mapping when needed",
		],
		dependencies: [
			"An existing Better Auth backend and browser client",
			"The supported @btst/better-auth-ui and Better Auth package cohort",
		],
		externalServices: [
			"The adopter's existing Better Auth endpoint; BTST does not host it",
		],
		supportedFrameworks: MAINTAINED_FRAMEWORKS,
		docsPath: "/plugins/better-auth-ui",
		sourcePath: "https://github.com/better-stack-ai/better-auth-ui",
	},
} as const satisfies Record<PluginKey, PluginDecisionMeta>;
