import type { DBAdapter as Adapter } from "@btst/db";
import { createEndpoint, defineBackendPlugin } from "@btst/stack/plugins/api";
import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { zodToFormSchema } from "@workspace/ui/lib/schema-converter";
import { cmsSchema as dbSchema } from "../db";
import {
	createListContentQuerySchema,
	DEFAULT_MAX_PAGE_SIZE,
	contentReadOptionsSchema,
	contentReadQuerySchema,
	slugsQuerySchema,
} from "../schemas";
import type {
	CMSBackendConfig,
	CMSBackendHooks,
	ContentType,
	CMSReadOptions,
} from "../types";
export { CMS_LIFECYCLE_HOOK_MIGRATIONS } from "./lifecycle-migrations";
import {
	getAllContentItems,
	getAllContentTypes,
	getContentItemById,
} from "./getters";
import {
	CMSContentItemParamsSchema,
	CMSContentTypeParamsSchema,
	CMSCreateContentItemBodySchema,
	CMSUpdateContentItemBodySchema,
	CMSRevisionParamsSchema,
	CMSRevisionsQuerySchema,
	createListQueryWithValidatedDefault,
	createCMSOperations,
} from "./operations";
import { CMS_QUERY_KEYS } from "./query-key-defs";

export {
	CMSContentItemParamsSchema,
	CMSContentTypeParamsSchema,
	CMSCreateContentItemBodySchema,
	CMSUpdateContentItemBodySchema,
} from "./operations";
export type {
	CMSBackendHooks,
	CMSCreateOperationContext,
	CMSCreateResultContext,
	CMSDeleteOperationContext,
	CMSDeleteResultContext,
	CMSOperationErrorContext,
	CMSOperationLifecycleContext,
	CMSUpdateOperationContext,
	CMSUpdateResultContext,
} from "../types";

/** Route keys returned by the CMS client plugin. */
export type CMSRouteKey =
	| "dashboard"
	| "contentList"
	| "newContent"
	| "editContent";

interface CMSPrefetchForRoute {
	(key: "dashboard" | "newContent", qc: QueryClient): Promise<void>;
	(
		key: "contentList",
		qc: QueryClient,
		params: {
			typeSlug: string;
			limit?: number;
			search?: string;
		} & CMSReadOptions,
	): Promise<void>;
	(
		key: "editContent",
		qc: QueryClient,
		params: { typeSlug: string; id: string } & CMSReadOptions,
	): Promise<void>;
}

/** Preserve form field order while normalizing JSON metadata key order. */
function schemasEqual(stored: string, configured: string): boolean {
	const normalize = (key: string, value: unknown): unknown =>
		key !== "properties" &&
		value &&
		typeof value === "object" &&
		!Array.isArray(value)
			? Object.fromEntries(
					Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
				)
			: value;
	try {
		return (
			JSON.stringify(JSON.parse(stored), normalize) ===
			JSON.stringify(JSON.parse(configured), normalize)
		);
	} catch {
		// A malformed stored schema still needs repair from the code definition.
		return false;
	}
}

async function syncContentTypes(
	adapter: Adapter,
	config: CMSBackendConfig,
): Promise<void> {
	for (const definition of config.contentTypes) {
		const jsonSchema = JSON.stringify(zodToFormSchema(definition.schema));
		const existing = await adapter.findOne<ContentType>({
			model: "contentType",
			where: [
				{ field: "slug", value: definition.slug, operator: "eq" as const },
			],
		});
		if (existing) {
			if (
				existing.name === definition.name &&
				(existing.description ?? null) === (definition.description ?? null) &&
				schemasEqual(existing.jsonSchema, jsonSchema) &&
				existing.fieldConfig == null &&
				existing.autoFormVersion === 2
			)
				continue;
			await adapter.update({
				model: "contentType",
				where: [{ field: "id", value: existing.id, operator: "eq" as const }],
				update: {
					name: definition.name,
					description: definition.description ?? null,
					jsonSchema,
					fieldConfig: null,
					autoFormVersion: 2,
					updatedAt: new Date(),
				},
			});
			continue;
		}
		try {
			await adapter.create({
				model: "contentType",
				data: {
					name: definition.name,
					slug: definition.slug,
					description: definition.description ?? null,
					jsonSchema,
					fieldConfig: null,
					autoFormVersion: 2,
					createdAt: new Date(),
					updatedAt: new Date(),
				},
			});
		} catch (error) {
			const nowExists = await adapter.findOne<ContentType>({
				model: "contentType",
				where: [
					{ field: "slug", value: definition.slug, operator: "eq" as const },
				],
			});
			if (nowExists) continue;
			throw new Error(
				`Failed to create content type "${definition.slug}": ${
					error instanceof Error ? error.message : "Unknown database error"
				}`,
			);
		}
	}
}

/** CMS backend plugin backed by one operation inventory for every transport. */
export const cmsBackendPlugin = (config: CMSBackendConfig) => {
	const { maxPageSize = DEFAULT_MAX_PAGE_SIZE, maxListOperationPageSize } =
		config;
	if (maxListOperationPageSize !== undefined) {
		if (!Number.isSafeInteger(maxPageSize) || maxPageSize < 1)
			throw new TypeError("maxPageSize must be a positive safe integer");
		if (
			!Number.isSafeInteger(maxListOperationPageSize) ||
			maxListOperationPageSize < maxPageSize
		)
			throw new TypeError(
				"maxListOperationPageSize must be a positive safe integer at least as large as maxPageSize",
			);
	}
	for (const type of config.contentTypes) {
		const policy = type.publication;
		if (!policy) continue;
		const field = type.schema.shape[policy.stateField];
		if (
			!field ||
			policy.scheduledValue === policy.publishedValue ||
			!z.safeParse(field, policy.scheduledValue).success ||
			!z.safeParse(field, policy.publishedValue).success
		) {
			throw new TypeError(
				`Invalid publication policy for content type "${type.slug}"`,
			);
		}
	}
	const publicationFor = (typeSlug: string, view?: string) =>
		view === "content"
			? config.contentTypes.find((type) => type.slug === typeSlug)?.publication
			: undefined;
	let syncPromise: Promise<void> | null = null;
	const ensureSynced = (adapter: Adapter) => {
		if (!syncPromise) {
			syncPromise = syncContentTypes(adapter, config).catch((error) => {
				syncPromise = null;
				throw error;
			});
		}
		return syncPromise;
	};
	const getContentTypesWithCounts = async (adapter: Adapter) => {
		const contentTypes = await getAllContentTypes(adapter);
		return Promise.all(
			contentTypes.map(async (contentType) => ({
				...contentType,
				itemCount: await adapter.count({
					model: "contentItem",
					where: [
						{
							field: "contentTypeId",
							value: contentType.id,
							operator: "eq" as const,
						},
					],
				}),
			})),
		);
	};

	/** Raw SSG path; unavailable from HTTP/request operation APIs. */
	const createCMSPrefetchForRoute = (adapter: Adapter): CMSPrefetchForRoute =>
		async function prefetchForRoute(
			key: CMSRouteKey,
			queryClient: QueryClient,
			params?: {
				typeSlug?: string;
				id?: string;
				limit?: number;
				search?: string;
			} & CMSReadOptions,
		): Promise<void> {
			await ensureSynced(adapter);
			switch (key) {
				case "dashboard":
				case "newContent":
					queryClient.setQueryData(
						CMS_QUERY_KEYS.typesList(),
						await getContentTypesWithCounts(adapter),
					);
					break;
				case "contentList": {
					const typeSlug = params?.typeSlug ?? "";
					const options = createListContentQuerySchema(
						config.maxPageSize,
					).parse({
						limit: params?.limit,
						search: params?.search,
						view: params?.view,
						fields: params?.fields,
					});
					const [contentTypes, contentItems] = await Promise.all([
						publicationFor(typeSlug, options.view)
							? Promise.resolve(null)
							: getContentTypesWithCounts(adapter),
						getAllContentItems(
							adapter,
							typeSlug,
							options,
							publicationFor(typeSlug, options.view),
						),
					]);
					if (contentTypes)
						queryClient.setQueryData(CMS_QUERY_KEYS.typesList(), contentTypes);
					queryClient.setQueryData(
						CMS_QUERY_KEYS.contentList({ typeSlug, ...options }),
						{
							pages: [
								{
									items: contentItems.items,
									total: contentItems.total,
									limit: contentItems.limit ?? 20,
									offset: contentItems.offset ?? 0,
								},
							],
							pageParams: [0],
						},
					);
					break;
				}
				case "editContent": {
					const typeSlug = params?.typeSlug ?? "";
					const id = params?.id ?? "";
					const options = contentReadOptionsSchema.parse({
						view: params?.view,
						fields: params?.fields,
					});
					const [contentTypes, fullItem] = await Promise.all([
						publicationFor(typeSlug, options.view)
							? Promise.resolve(null)
							: getContentTypesWithCounts(adapter),
						id ? getContentItemById(adapter, id) : Promise.resolve(null),
					]);
					const item =
						fullItem?.contentType?.slug === typeSlug
							? await getContentItemById(
									adapter,
									id,
									options,
									publicationFor(typeSlug, options.view),
								)
							: null;
					if (contentTypes)
						queryClient.setQueryData(CMS_QUERY_KEYS.typesList(), contentTypes);
					if (id) {
						queryClient.setQueryData(
							CMS_QUERY_KEYS.contentDetail(typeSlug, id, options),
							item,
						);
					}
					break;
				}
			}
		} as CMSPrefetchForRoute;

	return defineBackendPlugin({
		id: "cms",
		dbPlugin: dbSchema,
		operations: (adapter: Adapter) =>
			createCMSOperations(adapter, {
				ensureSynced: () => ensureSynced(adapter),
				contentTypes: config.contentTypes,
				getContentTypesWithCounts: () => getContentTypesWithCounts(adapter),
				...(maxListOperationPageSize !== undefined
					? { maxListOperationPageSize }
					: {}),
				maxPageSize,
				...(config.hooks ? { hooks: config.hooks as CMSBackendHooks } : {}),
			}),

		/** Lower-level SSG helper that intentionally bypasses auth and hooks. */
		raw: (adapter: Adapter) => ({
			prefetchForRoute: createCMSPrefetchForRoute(adapter),
		}),

		routes: (_adapter: Adapter, _context, operations) => {
			const listQuerySchema = createListQueryWithValidatedDefault(
				maxPageSize,
			).extend({ ...contentReadQuerySchema.shape, slugs: slugsQuerySchema });
			const paginationSchema = z.object({
				limit: z.coerce
					.number()
					.min(1)
					.max(config.maxPageSize ?? DEFAULT_MAX_PAGE_SIZE)
					.optional()
					.default(20),
				offset: z.coerce.number().min(0).optional().default(0),
			});
			const listContentTypes = createEndpoint(
				"/content-types",
				{ method: "GET", requireRequest: true },
				operations.listContentTypes.route(() => ({})),
			);
			const getContentTypeBySlug = createEndpoint(
				"/content-types/:slug",
				{
					method: "GET",
					params: CMSContentTypeParamsSchema,
					requireRequest: true,
				},
				operations.getContentTypeBySlug.route((ctx) => ctx.params),
			);
			const listContentItems = createEndpoint(
				"/content/:typeSlug",
				{
					method: "GET",
					params: z.object({ typeSlug: z.string().min(1) }),
					query: listQuerySchema,
					requireRequest: true,
				},
				operations.listContentItems.route((ctx) => ({
					typeSlug: ctx.params.typeSlug,
					query: ctx.query,
				})),
			);
			const getContentItem = createEndpoint(
				"/content/:typeSlug/:id",
				{
					method: "GET",
					params: CMSContentItemParamsSchema,
					query: contentReadQuerySchema,
					requireRequest: true,
				},
				operations.getContentItem.route((ctx) => ({
					...ctx.params,
					...ctx.query,
				})),
			);
			const createContentItem = createEndpoint(
				"/content/:typeSlug",
				{
					method: "POST",
					params: z.object({ typeSlug: z.string().min(1) }),
					body: CMSCreateContentItemBodySchema,
					requireRequest: true,
				},
				operations.createContentItem.route((ctx) => ({
					typeSlug: ctx.params.typeSlug,
					body: ctx.body,
				})),
			);
			const updateContentItem = createEndpoint(
				"/content/:typeSlug/:id",
				{
					method: "PUT",
					params: CMSContentItemParamsSchema,
					body: CMSUpdateContentItemBodySchema,
					requireRequest: true,
				},
				operations.updateContentItem.route((ctx) => ({
					...ctx.params,
					body: ctx.body,
				})),
			);
			const deleteContentItem = createEndpoint(
				"/content/:typeSlug/:id",
				{
					method: "DELETE",
					params: CMSContentItemParamsSchema,
					requireRequest: true,
				},
				operations.deleteContentItem.route((ctx) => ctx.params),
			);
			const listContentRevisions = createEndpoint(
				"/content/:typeSlug/:id/revisions",
				{
					method: "GET",
					params: CMSContentItemParamsSchema,
					query: CMSRevisionsQuerySchema,
					requireRequest: true,
				},
				operations.listContentRevisions.route((ctx) => ({
					...ctx.params,
					...ctx.query,
				})),
			);
			const restoreContentRevision = createEndpoint(
				"/content/:typeSlug/:id/revisions/:revisionId/restore",
				{
					method: "POST",
					params: CMSRevisionParamsSchema,
					requireRequest: true,
				},
				operations.restoreContentRevision.route((ctx) => ctx.params),
			);
			const getContentItemPopulated = createEndpoint(
				"/content/:typeSlug/:id/populated",
				{
					method: "GET",
					params: CMSContentItemParamsSchema,
					requireRequest: true,
				},
				operations.getContentItemPopulated.route((ctx) => ctx.params),
			);
			const listContentByRelation = createEndpoint(
				"/content/:typeSlug/by-relation",
				{
					method: "GET",
					params: z.object({ typeSlug: z.string().min(1) }),
					query: z
						.object({ field: z.string(), targetId: z.string() })
						.merge(paginationSchema)
						.merge(contentReadQuerySchema),
					requireRequest: true,
				},
				operations.listContentByRelation.route((ctx) => ({
					typeSlug: ctx.params.typeSlug,
					query: ctx.query,
				})),
			);
			const getInverseRelations = createEndpoint(
				"/content-types/:slug/inverse-relations",
				{
					method: "GET",
					params: CMSContentTypeParamsSchema,
					query: z.object({ itemId: z.string().optional() }),
					requireRequest: true,
				},
				operations.getInverseRelations.route((ctx) => ({
					slug: ctx.params.slug,
					query: ctx.query,
				})),
			);
			const listInverseRelationItems = createEndpoint(
				"/content-types/:slug/inverse-relations/:sourceType",
				{
					method: "GET",
					params: z.object({
						slug: z.string().min(1),
						sourceType: z.string().min(1),
					}),
					query: z
						.object({ itemId: z.string(), fieldName: z.string() })
						.merge(paginationSchema)
						.merge(contentReadQuerySchema),
					requireRequest: true,
				},
				operations.listInverseRelationItems.route((ctx) => ({
					slug: ctx.params.slug,
					sourceType: ctx.params.sourceType,
					query: ctx.query,
				})),
			);
			return {
				listContentTypes,
				getContentTypeBySlug,
				listContentItems,
				getContentItem,
				createContentItem,
				updateContentItem,
				listContentRevisions,
				restoreContentRevision,
				deleteContentItem,
				getContentItemPopulated,
				listContentByRelation,
				getInverseRelations,
				listInverseRelationItems,
			} as const;
		},
	});
};

export type CMSApiRouter = ReturnType<
	ReturnType<typeof cmsBackendPlugin>["routes"]
>;
