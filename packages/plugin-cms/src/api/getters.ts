import { isPublishedContent } from "./publication";
import type { CMSPublicationPolicy } from "../types";
import type { DBAdapter as Adapter } from "@btst/db";
import {
	DEFAULT_MAX_PAGE_SIZE,
	exactSlugsSchema,
	contentReadOptionsSchema,
	normalizeContentFields,
} from "../schemas";
import type {
	ContentType,
	ContentItem,
	ContentItemWithType,
	ContentRelation,
	SerializedContentType,
	SerializedContentItem,
	SerializedContentItemWithType,
	CMSReadOptions,
	CMSContentFields,
	CMSSelectedData,
	CMSReadView,
	CMSContentItemResult,
} from "../types";

/** Invalid CMS content-field selection supplied to a lower-level read. */
export class CMSContentSelectionError extends Error {}

/** @internal Validate against schema properties before reading/projecting a page. */
export function validateContentReadOptions(
	contentType: Pick<ContentType, "jsonSchema"> | undefined,
	options?: CMSReadOptions,
): void {
	contentReadOptionsSchema.parse(options ?? {});
	if (options?.fields === undefined) return;
	if (options.view !== "content") {
		throw new CMSContentSelectionError("fields requires view: content");
	}
	const properties = contentType
		? JSON.parse(contentType.jsonSchema).properties
		: undefined;
	for (const field of options.fields) {
		if (!properties || !Object.hasOwn(properties, field)) {
			throw new CMSContentSelectionError(
				`Unknown top-level content field: ${field}`,
			);
		}
	}
}

/** Apply output options only after filtering and request authorization checks. */
export function applyContentReadOptions<
	TItem extends Pick<
		SerializedContentItemWithType,
		"id" | "slug" | "parsedData" | "createdAt" | "updatedAt"
	>,
	TView extends CMSReadView = undefined,
	const TFields extends CMSContentFields = undefined,
>(
	item: TItem,
	options?: CMSReadOptions<TView, TFields>,
): TView extends "content"
	? Omit<
			Pick<TItem, "id" | "slug" | "parsedData" | "createdAt" | "updatedAt">,
			"parsedData"
		> & { parsedData: CMSSelectedData<TItem["parsedData"], TFields> }
	: TItem {
	const result =
		options?.view === "content"
			? {
					id: item.id,
					slug: item.slug,
					parsedData: options.fields
						? Object.fromEntries(
								normalizeContentFields(options.fields)!
									.filter((field) => Object.hasOwn(item.parsedData, field))
									.map((field) => [
										field,
										(item.parsedData as Record<string, unknown>)[field],
									]),
							)
						: item.parsedData,
					createdAt: item.createdAt,
					updatedAt: item.updatedAt,
				}
			: item;
	return result as TView extends "content"
		? Omit<
				Pick<TItem, "id" | "slug" | "parsedData" | "createdAt" | "updatedAt">,
				"parsedData"
			> & { parsedData: CMSSelectedData<TItem["parsedData"], TFields> }
		: TItem;
}

/**
 * Serialize a ContentType for SSR/SSG use (convert dates to strings).
 * Applies lazy migration for legacy schemas (version 1 → 2).
 */
export function serializeContentType(ct: ContentType): SerializedContentType {
	const needsMigration = !ct.autoFormVersion || ct.autoFormVersion < 2;
	const migratedJsonSchema = needsMigration
		? migrateToUnifiedSchema(ct.jsonSchema, ct.fieldConfig)
		: ct.jsonSchema;

	return {
		id: ct.id,
		name: ct.name,
		slug: ct.slug,
		description: ct.description,
		jsonSchema: migratedJsonSchema,
		createdAt: ct.createdAt.toISOString(),
		updatedAt: ct.updatedAt.toISOString(),
	};
}

export function migrateToUnifiedSchema(
	jsonSchemaStr: string,
	fieldConfigStr: string | null | undefined,
): string {
	if (!fieldConfigStr) return jsonSchemaStr;
	try {
		const jsonSchema = JSON.parse(jsonSchemaStr);
		const fieldConfig = JSON.parse(fieldConfigStr);
		if (!jsonSchema.properties || typeof fieldConfig !== "object") {
			return jsonSchemaStr;
		}
		for (const [key, config] of Object.entries(fieldConfig)) {
			if (
				jsonSchema.properties[key] &&
				typeof config === "object" &&
				config !== null &&
				"fieldType" in config
			) {
				jsonSchema.properties[key].fieldType = (
					config as { fieldType: string }
				).fieldType;
			}
		}
		return JSON.stringify(jsonSchema);
	} catch {
		return jsonSchemaStr;
	}
}

/**
 * Serialize a ContentItem for SSR/SSG use (convert dates to strings).
 */
export function serializeContentItem(item: ContentItem): SerializedContentItem {
	return {
		...item,
		publishAt: item.publishAt?.toISOString() ?? null,
		createdAt: item.createdAt.toISOString(),
		updatedAt: item.updatedAt.toISOString(),
	};
}

/**
 * Serialize a ContentItem with parsed data and joined ContentType.
 * Throws a SyntaxError if `item.data` is not valid JSON, so corrupted rows
 * produce a visible, debuggable error rather than silently returning null.
 */
export function serializeContentItemWithType(
	item: ContentItemWithType,
): SerializedContentItemWithType {
	const parsedData = JSON.parse(item.data) as Record<string, unknown>;
	return {
		...serializeContentItem(item),
		parsedData,
		contentType: item.contentType
			? serializeContentType(item.contentType)
			: undefined,
	};
}

/**
 * Retrieve all content types.
 * Pure DB function — no hooks, no HTTP context. Safe for SSG and server-side use.
 *
 * @remarks **Security:** Operation authorization and lifecycle hooks are NOT called. The caller is
 * responsible for any access-control checks before invoking this function.
 *
 * @param adapter - The database adapter
 */
export async function getAllContentTypes(
	adapter: Adapter,
): Promise<SerializedContentType[]> {
	const contentTypes = await adapter.findMany<ContentType>({
		model: "contentType",
		sortBy: { field: "name", direction: "asc" },
	});
	return contentTypes.map(serializeContentType);
}

/**
 * Case-insensitive substring match against an item's slug and the string
 * values of its parsed data (one level deep — nested objects/arrays of
 * primitives are scanned, deeper structures are skipped).
 */
function contentItemMatchesSearch(
	item: SerializedContentItemWithType,
	searchLower: string,
): boolean {
	if (item.slug.toLowerCase().includes(searchLower)) return true;

	const matchesValue = (value: unknown): boolean =>
		typeof value === "string" && value.toLowerCase().includes(searchLower);

	return Object.values(item.parsedData).some((value) => {
		if (matchesValue(value)) return true;
		if (Array.isArray(value)) return value.some(matchesValue);
		if (typeof value === "object" && value !== null) {
			return Object.values(value).some(matchesValue);
		}
		return false;
	});
}

/**
 * Retrieve all content items for a given content type, with optional pagination
 * and free-text search.
 * Pure DB function — no hooks, no HTTP context. Safe for SSG and server-side use.
 *
 * @remarks **Security:** Operation authorization and lifecycle hooks are NOT
 * called. The caller is responsible for any access-control checks before
 * invoking this function.
 *
 * @param adapter - The database adapter
 * @param contentTypeSlug - The slug of the content type to query
 * @param params - Optional filter/pagination parameters. `search` matches
 * case-insensitively against item slugs and string values in the item data.
 */
export async function getAllContentItems<
	TView extends CMSReadView = undefined,
	const TFields extends CMSContentFields = undefined,
>(
	adapter: Adapter,
	contentTypeSlug: string,
	params?: {
		slug?: string;
		slugs?: readonly string[];
		limit?: number;
		offset?: number;
		search?: string;
	} & CMSReadOptions<TView, TFields>,
	publication?: CMSPublicationPolicy,
): Promise<{
	items: CMSContentItemResult<Record<string, unknown>, TView, TFields>[];
	total: number;
	limit?: number;
	offset?: number;
}> {
	const contentType = await adapter.findOne<ContentType>({
		model: "contentType",
		where: [
			{
				field: "slug",
				value: contentTypeSlug,
				operator: "eq" as const,
			},
		],
	});

	if (!contentType) {
		return {
			items: [],
			total: 0,
			limit: params?.limit,
			offset: params?.offset,
		};
	}

	validateContentReadOptions(contentType, params);
	const whereConditions: Array<{
		field: string;
		value: string | string[];
		operator: "eq" | "in";
	}> = [
		{
			field: "contentTypeId",
			value: contentType.id,
			operator: "eq" as const,
		},
	];

	if (params?.slug) {
		whereConditions.push({
			field: "slug",
			value: params.slug,
			operator: "eq" as const,
		});
	}

	if (params?.slugs !== undefined) {
		const slugs = exactSlugsSchema.parse(params.slugs);
		if (slugs.length === 0)
			return {
				items: [],
				total: 0,
				limit: params.limit,
				offset: params.offset,
			};
		whereConditions.push({
			field: "slug",
			value: [...new Set(slugs)],
			operator: "in",
		});
	}

	// Free-text search must remain in-memory: item data is stored as a JSON
	// string, so the adapter cannot match individual field values. All other
	// filters above are pushed to DB; when searching, pagination happens
	// after the in-memory pass so `total` reflects the filtered set.
	// Only types without a publication policy cap search at one database batch.
	const search = params?.search?.trim();
	const needsInMemoryFilter = !!search || !!publication;

	// TODO: remove cast once @btst/db types expose adapter.count()
	const dbTotal: number | undefined = !needsInMemoryFilter
		? await adapter.count({
				model: "contentItem",
				where: whereConditions,
			})
		: undefined;

	const items: ContentItemWithType[] = [];
	for (let scanOffset = 0; ; scanOffset += DEFAULT_MAX_PAGE_SIZE) {
		const batch = await adapter.findMany<ContentItemWithType>({
			model: "contentItem",
			where: whereConditions,
			limit: !needsInMemoryFilter ? params?.limit : DEFAULT_MAX_PAGE_SIZE,
			offset: needsInMemoryFilter ? scanOffset : params?.offset,
			// Imports can share a timestamp. Use a unique order across batches.
			sortBy: publication
				? { field: "id", direction: "asc" }
				: { field: "createdAt", direction: "desc" },
			join: { contentType: true },
		});
		items.push(...batch);
		// Preserve the existing search cap for unconfigured types; configured
		// public reads must include older published records before pagination.
		if (!publication || batch.length < DEFAULT_MAX_PAGE_SIZE) break;
	}

	// Stable sort keeps the adapter's ID order for equal creation times.
	const visible = publication
		? items
				.filter((item) => isPublishedContent(item, publication))
				.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
		: items;
	let result = visible.map(serializeContentItemWithType);

	if (needsInMemoryFilter) {
		const searchLower = search?.toLowerCase();
		result = result.filter(
			(item) => !searchLower || contentItemMatchesSearch(item, searchLower),
		);

		const total = result.length;
		const offset = params?.offset ?? 0;
		const limit = params?.limit;
		result = result.slice(
			offset,
			limit !== undefined ? offset + limit : undefined,
		);
		return {
			items: result.map((item) => applyContentReadOptions(item, params)),
			total,
			limit: params?.limit,
			offset: params?.offset,
		};
	}

	return {
		items: result.map((item) => applyContentReadOptions(item, params)),
		total: dbTotal ?? result.length,
		limit: params?.limit,
		offset: params?.offset,
	};
}

/**
 * Retrieve a single content item by its ID.
 * Returns null if the item is not found.
 * Pure DB function — no hooks, no HTTP context. Safe for SSG and server-side use.
 *
 * @remarks **Security:** Operation authorization and lifecycle hooks are NOT called. The caller is
 * responsible for any access-control checks before invoking this function.
 *
 * @param adapter - The database adapter
 * @param id - The content item ID (UUID)
 */
export async function getContentItemById<
	TView extends CMSReadView = undefined,
	const TFields extends CMSContentFields = undefined,
>(
	adapter: Adapter,
	id: string,
	options?: CMSReadOptions<TView, TFields>,
	publication?: CMSPublicationPolicy,
): Promise<CMSContentItemResult<
	Record<string, unknown>,
	TView,
	TFields
> | null> {
	const item = await adapter.findOne<ContentItemWithType>({
		model: "contentItem",
		where: [{ field: "id", value: id, operator: "eq" as const }],
		join: { contentType: true },
	});
	if (!item || (publication && !isPublishedContent(item, publication)))
		return null;
	validateContentReadOptions(item.contentType, options);
	return applyContentReadOptions(serializeContentItemWithType(item), options);
}

/**
 * Retrieve a single content item by its slug within a content type.
 * Returns null if the content type or item is not found.
 * Pure DB function — no hooks, no HTTP context. Safe for SSG and server-side use.
 *
 * @remarks **Security:** Operation authorization and lifecycle hooks are NOT called. The caller is
 * responsible for any access-control checks before invoking this function.
 *
 * @param adapter - The database adapter
 * @param contentTypeSlug - The slug of the content type
 * @param slug - The slug of the content item
 */
export async function getContentItemBySlug<
	TView extends CMSReadView = undefined,
	const TFields extends CMSContentFields = undefined,
>(
	adapter: Adapter,
	contentTypeSlug: string,
	slug: string,
	options?: CMSReadOptions<TView, TFields>,
	publication?: CMSPublicationPolicy,
): Promise<CMSContentItemResult<
	Record<string, unknown>,
	TView,
	TFields
> | null> {
	const contentType = await adapter.findOne<ContentType>({
		model: "contentType",
		where: [
			{
				field: "slug",
				value: contentTypeSlug,
				operator: "eq" as const,
			},
		],
	});

	if (!contentType) {
		return null;
	}
	validateContentReadOptions(contentType, options);

	const item = await adapter.findOne<ContentItemWithType>({
		model: "contentItem",
		where: [
			{
				field: "contentTypeId",
				value: contentType.id,
				operator: "eq" as const,
			},
			{ field: "slug", value: slug, operator: "eq" as const },
		],
		join: { contentType: true },
	});

	if (!item || (publication && !isPublishedContent(item, publication))) {
		return null;
	}

	return applyContentReadOptions(serializeContentItemWithType(item), options);
}

/** Parameters for a page of items referencing one relation target. */
export interface ContentItemsByRelationParams<
	TView extends CMSReadView = CMSReadView,
	TFields extends CMSContentFields = CMSContentFields,
> extends CMSReadOptions<TView, TFields> {
	/** Declared top-level relation field on the source content type. */
	field: string;
	/** ID of the item referenced by the relation. */
	targetId: string;
	/** Number of items to return (default: 20). */
	limit?: number;
	/** Number of matching items to skip (default: 0). */
	offset?: number;
}

/** A page of unique related items, ordered by creation time then ID descending. */
export interface ContentItemsByRelationResult<
	TView extends CMSReadView = undefined,
	TFields extends CMSContentFields = undefined,
> {
	items: CMSContentItemResult<Record<string, unknown>, TView, TFields>[];
	total: number;
	limit: number;
	offset: number;
}

/**
 * Retrieve source items whose relation field references a target item.
 * Unique source IDs are discovered in source order, metadata is read in
 * bounded batches, and full content is fetched only for the requested page.
 * Scheduled public content is excluded before transferring its body. Internal
 * scans still grow with relation count on every page; this does not promise
 * constant query counts or native joins.
 * Set `view: "content"` for identity, parsed content and serialized timestamps
 * without the editor envelope. Omitting it preserves the full item response.
 *
 * @remarks This lower-level read does not authorize requests, validate relation
 * configuration or target access, or compose lifecycle hooks. Callers own those
 * checks and pagination validation. Use `forRequest(request).operations.cms` for
 * request work or trusted operations for validated, lifecycle-aware server work.
 */
export async function getContentItemsByRelation<
	TView extends CMSReadView = undefined,
	const TFields extends CMSContentFields = undefined,
>(
	adapter: Adapter,
	contentTypeSlug: string,
	params: ContentItemsByRelationParams<TView, TFields>,
	publication?: CMSPublicationPolicy,
): Promise<ContentItemsByRelationResult<TView, TFields>> {
	const contentType = await adapter.findOne<ContentType>({
		model: "contentType",
		where: [{ field: "slug", value: contentTypeSlug, operator: "eq" }],
	});
	if (!contentType) {
		return {
			items: [],
			total: 0,
			limit: params.limit ?? 20,
			offset: params.offset ?? 0,
		};
	}
	validateContentReadOptions(contentType, params);
	const result = await getContentItemsByRelationForType(
		adapter,
		contentType,
		params,
		publication,
	);
	return {
		...result,
		items: result.items.map((item) => applyContentReadOptions(item, params)),
	};
}

/** @internal Reuses the checked source type without resolving its slug again. */
export async function getContentItemsByRelationForType(
	adapter: Adapter,
	contentType: ContentType,
	params: ContentItemsByRelationParams,
	publication?: CMSPublicationPolicy,
): Promise<ContentItemsByRelationResult> {
	const limit = params.limit ?? 20;
	const offset = params.offset ?? 0;
	// Keep ID predicates below SQLite's legacy 999-parameter limit.
	const batchSize = 500;
	const sourceIds = new Set<string>();
	for (let relationOffset = 0; ; relationOffset += batchSize) {
		const relations = await adapter.findMany<Pick<ContentRelation, "sourceId">>(
			{
				model: "contentRelation",
				where: [
					{ field: "targetId", value: params.targetId, operator: "eq" },
					{ field: "fieldName", value: params.field, operator: "eq" },
				],
				select: ["sourceId"],
				limit: batchSize,
				offset: relationOffset,
				sortBy: { field: "sourceId", direction: "asc" },
			},
		);
		for (const relation of relations) sourceIds.add(relation.sourceId);
		if (relations.length < batchSize) break;
	}

	const ids = [...sourceIds];
	type RelationMetadata =
		| Pick<ContentItem, "id" | "createdAt">
		| Pick<ContentItem, "id" | "createdAt" | "data" | "publishAt">;
	const visibleMetadata: Pick<ContentItem, "id" | "createdAt">[] = [];
	for (let start = 0; start < ids.length; start += batchSize) {
		const metadata = await adapter.findMany<RelationMetadata>({
			model: "contentItem",
			where: [
				{
					field: "id",
					value: ids.slice(start, start + batchSize),
					operator: "in",
				},
				{ field: "contentTypeId", value: contentType.id, operator: "eq" },
				...(publication
					? [{ field: "publishAt", value: null, operator: "eq" as const }]
					: []),
			],
			select: publication
				? ["id", "createdAt", "data", "publishAt"]
				: ["id", "createdAt"],
			limit: batchSize,
		});
		for (const item of metadata) {
			if (
				!publication ||
				("data" in item && isPublishedContent(item, publication))
			) {
				visibleMetadata.push({ id: item.id, createdAt: item.createdAt });
			}
		}
	}
	visibleMetadata.sort(
		(left, right) =>
			right.createdAt.getTime() - left.createdAt.getTime() ||
			(left.id < right.id ? 1 : left.id > right.id ? -1 : 0),
	);
	const pageIds = visibleMetadata
		.slice(offset, offset + limit)
		.map((item) => item.id);
	const itemsById = new Map<string, ContentItemWithType>();
	for (let start = 0; start < pageIds.length; start += batchSize) {
		const items = await adapter.findMany<ContentItemWithType>({
			model: "contentItem",
			where: [
				{
					field: "id",
					value: pageIds.slice(start, start + batchSize),
					operator: "in",
				},
				{ field: "contentTypeId", value: contentType.id, operator: "eq" },
			],
			limit: batchSize,
			join: { contentType: true },
		});
		for (const item of items) itemsById.set(item.id, item);
	}
	return {
		items: pageIds.flatMap((id) => {
			const item = itemsById.get(id);
			return item && (!publication || isPublishedContent(item, publication))
				? [serializeContentItemWithType(item)]
				: [];
		}),
		total: visibleMetadata.length,
		limit,
		offset,
	};
}
