import { createMemoryAdapter } from "@btst/adapter-memory";
import type { DBAdapter as Adapter } from "@btst/db";
import { createBackendStack } from "@btst/stack/api";
import { defineAuthorization } from "@btst/stack/authorization";
import { createServerAuth } from "@btst/stack/authorization/server";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
	cmsBackendPlugin,
	CMS_QUERY_KEYS,
	getContentItemsByRelation,
	getAllContentItems,
	getContentItemById,
	getContentItemBySlug,
} from "../api";
import { cmsPermissions } from "../permissions";
import type { CMSBackendConfig, CMSBackendHooks } from "../types";

const policy = {
	stateField: "status",
	scheduledValue: "scheduled",
	publishedValue: "published",
};
const schema = z.object({
	title: z.string(),
	status: z.enum(["draft", "scheduled", "published"]),
});
const due = "2020-01-01T10:00:00.000Z";
const future = "2099-01-01T10:00:00.000Z";
function setup(
	hooks?: CMSBackendHooks,
	limits?: Pick<CMSBackendConfig, "maxPageSize" | "maxListOperationPageSize">,
) {
	let adapter!: Adapter;
	const authorization = defineAuthorization({
		identity: z.object({ id: z.string() }),
		permissions: [cmsPermissions] as const,
		rules: ({ cms }) => [
			cms.contentType.read.allow(),
			cms.record.create.allow(),
			cms.record.update.allow(),
			cms.record.delete.allow(),
			cms.record.read.when(
				({ identity, facts }) => !!identity || facts.view === "content",
			),
		],
	});
	const backend = createBackendStack({
		basePath: "/api",
		adapter: (db) => (adapter = createMemoryAdapter(db)({})),
		auth: createServerAuth({
			authorization,
			getIdentity: ({ request }) =>
				request.headers.has("x-editor") ? { id: "editor" } : null,
		}),
		plugins: {
			cms: cmsBackendPlugin({
				contentTypes: [
					{
						name: "Article",
						slug: "article",
						schema: schema.extend({
							related: z
								.object({ id: z.string() })
								.optional()
								.meta({
									fieldType: "relation",
									relation: {
										type: "belongsTo",
										targetType: "page",
										displayField: "title",
									},
								}),
						}),
						publication: policy,
					},
					{ name: "Page", slug: "page", schema },
				],
				...limits,
				hooks,
			}),
		},
	});
	const ops = backend.trusted.cms;
	const create = (
		slug: string,
		status = "scheduled",
		publishAt: string | null = due,
		typeSlug = "article",
	) =>
		ops.createContentItem({
			typeSlug,
			body: { slug, data: { title: slug, status }, publishAt },
		});
	return { backend, ops, create, adapter: () => adapter };
}

describe("CMS scheduled publication", () => {
	it("allows larger direct list pages without expanding HTTP or relation limits", async () => {
		const { backend, create, ops, adapter } = setup(undefined, {
			maxPageSize: 2,
			maxListOperationPageSize: 24,
		});
		for (const slug of ["one", "two", "three", "four", "five"])
			await create(slug, "published", null);
		const draft = await create("draft", "draft", null);
		await create("future", "published", future);
		const request = backend.forRequest(new Request("http://localhost/api"))
			.operations.cms;
		const list = (limit: number, offset = 0) =>
			request.listContentItems({
				typeSlug: "article",
				query: { view: "content", limit, offset, fields: ["title"] },
			});
		const reads = vi.spyOn(adapter(), "findMany");
		const scans = () =>
			reads.mock.calls.filter(([args]) => args.model === "contentItem").length;
		const small = [...(await list(2)).items, ...(await list(2, 2)).items];
		expect(scans()).toBe(2);
		reads.mockClear();
		const page = await list(4);
		expect(scans()).toBe(1);
		expect(page).toEqual({ items: small, total: 5, limit: 4, offset: 0 });
		const last = await list(4, 4);
		expect(last.items).toHaveLength(1);
		expect(
			[...page.items, ...last.items].map((item) => item.slug).sort(),
		).toEqual(["five", "four", "one", "three", "two"]);
		expect(page.items[0]?.parsedData).toEqual({ title: page.items[0]?.slug });
		expect(await list(24)).toMatchObject({ limit: 24, total: 5 });
		await expect(list(25)).rejects.toThrow(z.ZodError);
		await expect(
			request.listContentItems({ typeSlug: "article", query: { limit: 4 } }),
		).rejects.toMatchObject({ statusCode: 401 });
		const http = (query: string) =>
			backend.handler(
				new Request(
					"http://localhost/api/content/article?view=content" + query,
				),
			);
		expect((await http("&limit=3")).status).toBe(400);
		expect((await (await http("&limit=2")).json()).items).toHaveLength(2);
		expect(await (await http("")).json()).toMatchObject({ limit: 2, total: 5 });
		await expect(
			ops.listContentByRelation({
				typeSlug: "article",
				query: { field: "related", targetId: draft.id, limit: 3 },
			}),
		).rejects.toThrow(z.ZodError);
		await expect(
			ops.listInverseRelationItems({
				slug: "page",
				sourceType: "article",
				query: { itemId: draft.id, fieldName: "related", limit: 3 },
			}),
		).rejects.toThrow(z.ZodError);
		await ops.updateContentItem({
			typeSlug: "article",
			id: draft.id,
			body: { data: { title: "updated", status: "published" } },
		});
		expect(await list(4)).toMatchObject({ total: 6 });
		expect(
			await ops.listContentItems({
				typeSlug: "article",
				query: { limit: 4 },
			}),
		).toMatchObject({ total: 7, limit: 4 });
	});

	it("keeps the existing list ceiling by default and rejects invalid overrides", async () => {
		const { ops } = setup(undefined, { maxPageSize: 40 });
		await expect(
			ops.listContentItems({
				typeSlug: "article",
				query: { limit: 41 },
			}),
		).rejects.toThrow(z.ZodError);
		for (const maxListOperationPageSize of [
			0,
			999,
			1000.5,
			NaN,
			Infinity,
			Number.MAX_SAFE_INTEGER + 1,
		]) {
			expect(() =>
				cmsBackendPlugin({ contentTypes: [], maxListOperationPageSize }),
			).toThrow(/maxListOperationPageSize/);
		}
	});

	it("filters collection reads by exact slugs before publication and pagination", async () => {
		const { backend, create } = setup();
		await create("chapter-one", "published", null);
		await create("chapter-two", "published", null);
		await create("chapter-twenty", "published", null);
		await create("chapter-draft", "draft", null);
		const ops = backend.forRequest(new Request("http://localhost/api"))
			.operations.cms;
		const slugs = [
			"chapter-two",
			"chapter-one",
			"chapter-two",
			"chapter-draft",
			"missing",
		];
		const page = await ops.listContentItems({
			typeSlug: "article",
			query: { view: "content", slugs, limit: 1 },
		});
		expect(page.total).toBe(2);
		expect(page.items).toHaveLength(1);
		const get = (slugs: string) =>
			backend.handler(
				new Request(
					"http://localhost/api/content/article?" +
						new URLSearchParams({ view: "content", slugs }),
				),
			);
		const response = await get(JSON.stringify(slugs));
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(
			body.items.map((item: { slug: string }) => item.slug).sort(),
		).toEqual(["chapter-one", "chapter-two"]);
		expect(await (await get("[]")).json()).toMatchObject({
			items: [],
			total: 0,
		});
		for (const value of [
			"chapter",
			'[""]',
			JSON.stringify(Array(101).fill("chapter-one")),
		])
			expect((await get(value)).status).toBe(400);
	});

	it("keeps outstanding schedules and private states out of public list/detail/search/SSG while editors retain access", async () => {
		const { backend, ops, create, adapter } = setup();
		const hidden = await create("future", "published", future);
		await create("draft", "draft", null);
		await create("overdue", "scheduled", due);
		const visible = await create("visible", "published", null);
		const publicOps = backend.forRequest(new Request("http://localhost/api"))
			.operations.cms;
		const page = await publicOps.listContentItems({
			typeSlug: "article",
			query: { view: "content", limit: 1 },
		});
		expect(page).toMatchObject({ total: 1, items: [{ id: visible.id }] });
		expect(
			(
				await publicOps.listContentItems({
					typeSlug: "article",
					query: { view: "content", search: "future" },
				})
			).total,
		).toBe(0);
		expect(
			(
				await publicOps.listContentItems({
					typeSlug: "article",
					query: { view: "content", slug: "future" },
				})
			).total,
		).toBe(0);
		await expect(
			publicOps.getContentItem({
				typeSlug: "article",
				id: hidden.id,
				view: "content",
			}),
		).rejects.toMatchObject({ statusCode: 404 });
		await expect(
			publicOps.getContentItem({ typeSlug: "article", id: hidden.id }),
		).rejects.toThrow();
		expect(
			(await ops.listContentItems({ typeSlug: "article", query: {} })).total,
		).toBe(4);
		expect(
			await getContentItemById(
				adapter(),
				hidden.id,
				{ view: "content" },
				policy,
			),
		).toBeNull();
		expect(
			await getContentItemBySlug(
				adapter(),
				"article",
				"future",
				{ view: "content" },
				policy,
			),
		).toBeNull();
		expect(
			(
				await getAllContentItems(
					adapter(),
					"article",
					{ view: "content" },
					policy,
				)
			).total,
		).toBe(1);
		const qc = new QueryClient();
		await backend.raw.cms.prefetchForRoute("contentList", qc, {
			typeSlug: "article",
			view: "content",
		});
		const cached = qc.getQueryData<any>(
			CMS_QUERY_KEYS.contentList({
				typeSlug: "article",
				view: "content",
				limit: 20,
			}),
		);
		expect(cached.pages[0].total).toBe(1);
		expect(qc.getQueryData(CMS_QUERY_KEYS.typesList())).toBeUndefined();
		await backend.raw.cms.prefetchForRoute("editContent", qc, {
			typeSlug: "page",
			id: hidden.id,
			view: "content",
		});
		expect(
			qc.getQueryData(
				CMS_QUERY_KEYS.contentDetail("page", hidden.id, { view: "content" }),
			),
		).toBeNull();
	});

	it("publishes once across concurrent dispatches, records a revision, and invokes update/revalidation hooks", async () => {
		const before = vi.fn(),
			after = vi.fn(),
			revalidate = vi.fn();
		const { ops, create } = setup({
			onBeforeUpdateContent: before,
			onAfterUpdateContent: after,
			onAfterPublishContent: revalidate,
		});
		const item = await create("due");
		const runs = await Promise.all([
			ops.dispatchDueContent({}),
			ops.dispatchDueContent({}),
		]);
		expect(runs.flatMap((run) => run.published)).toEqual([item.id]);
		expect(runs.flatMap((run) => run.failures)).toEqual([]);
		expect(before).toHaveBeenCalledTimes(1);
		expect(after).toHaveBeenCalledTimes(1);
		expect(revalidate).toHaveBeenCalledTimes(1);
		const published = await ops.getContentItem({
			typeSlug: "article",
			id: item.id,
		});
		expect(published).toMatchObject({
			publishAt: null,
			parsedData: { status: "published" },
		});
		const revisions = await ops.listContentRevisions({
			typeSlug: "article",
			id: item.id,
		});
		expect(revisions.items.map((r) => r.version)).toEqual([2, 1]);
		expect(JSON.parse(revisions.items[0]!.data).status).toBe("published");
	});

	it("keeps dispatch lifecycle contexts and committed results immutable across hooks", async () => {
		const revalidate = vi.fn();
		const { ops, create } = setup({
			onBeforeUpdateContent: (_id, _data, context) => {
				expect(Reflect.set(context.input.body.data!, "status", "draft")).toBe(
					false,
				);
				expect(Reflect.set(context.input.body, "publishAt", future)).toBe(
					false,
				);
				expect(Reflect.set(context.facts, "recordId", "another-record")).toBe(
					false,
				);
			},
			onAfterUpdateContent: (item, context) => {
				expect(Reflect.set(item, "slug", "wrong-path")).toBe(false);
				expect(Reflect.set(item.parsedData, "status", "draft")).toBe(false);
				expect(
					Reflect.set(context.result.parsedData, "title", "wrong-title"),
				).toBe(false);
			},
			onAfterPublishContent: revalidate,
		});
		const item = await create("immutable");
		const run = await ops.dispatchDueContent({});
		expect(run).toMatchObject({ published: [item.id], failures: [] });
		expect(revalidate).toHaveBeenCalledWith(
			expect.objectContaining({
				slug: "immutable",
				parsedData: { title: "immutable", status: "published" },
			}),
			expect.objectContaining({
				facts: expect.objectContaining({ recordId: item.id }),
			}),
		);
		expect(
			(await ops.getContentItem({ typeSlug: "article", id: item.id }))
				.parsedData,
		).toEqual({ title: "immutable", status: "published" });
	});

	it("rechecks cancellation and rescheduling that occur in a before-update hook", async () => {
		let change: (() => Promise<unknown>) | undefined;
		const { ops, create, adapter } = setup({
			onBeforeUpdateContent: async () => {
				await change?.();
			},
		});
		for (const publishAt of [null, new Date(future)]) {
			const item = await create(publishAt ? "rescheduled" : "canceled");
			change = () =>
				adapter().update({
					model: "contentItem",
					where: [{ field: "id", value: item.id }],
					update: { publishAt },
				});
			const run = await ops.dispatchDueContent({});
			expect(run.skipped).toEqual([item.id]);
			expect(run.published).toEqual([]);
			expect(
				(await ops.listContentRevisions({ typeSlug: "article", id: item.id }))
					.total,
			).toBe(1);
		}
	});

	it("does not activate unconfigured types, future schedules, or explicitly cleared schedules", async () => {
		const { ops, create } = setup();
		const legacy = await create("legacy", "scheduled", due, "page");
		await create("future", "scheduled", future);
		const cleared = await create("cleared");
		await ops.updateContentItem({
			typeSlug: "article",
			id: cleared.id,
			body: { publishAt: null },
		});
		expect(await ops.dispatchDueContent({})).toMatchObject({
			scanned: 0,
			published: [],
			failures: [],
		});
		expect(
			(
				await ops.listContentItems({
					typeSlug: "page",
					query: { view: "content" },
				})
			).items[0]!.id,
		).toBe(legacy.id);
	});

	it("filters direct and inverse relation content before counts and pagination", async () => {
		const { ops, create } = setup();
		const target = await create("target", "published", null, "page");
		for (const [slug, status, publishAt] of [
			["hidden", "scheduled", due],
			["visible", "published", null],
		] as const) {
			await ops.createContentItem({
				typeSlug: "article",
				body: {
					slug,
					data: { title: slug, status, related: { id: target.id } },
					publishAt,
				},
			});
		}
		const direct = await ops.listContentByRelation({
			typeSlug: "article",
			query: {
				field: "related",
				targetId: target.id,
				view: "content",
				limit: 1,
			},
		});
		expect(direct).toMatchObject({ total: 1, items: [{ slug: "visible" }] });
		const inverse = await ops.listInverseRelationItems({
			slug: "page",
			sourceType: "article",
			query: {
				itemId: target.id,
				fieldName: "related",
				view: "content",
				limit: 1,
			},
		});
		expect(inverse).toMatchObject({ total: 1, items: [{ slug: "visible" }] });
	});

	it("rechecks visibility when relation data changes after the metadata read", async () => {
		const { ops, create, adapter } = setup();
		const target = await create("target", "published", null, "page");
		const source = await ops.createContentItem({
			typeSlug: "article",
			body: {
				slug: "source",
				data: {
					title: "source",
					status: "published",
					related: { id: target.id },
				},
				publishAt: null,
			},
		});
		const originalFindMany = adapter().findMany.bind(adapter());
		const spy = vi
			.spyOn(adapter(), "findMany")
			.mockImplementation(async (input: any) => {
				if (input.model === "contentItem" && input.join) {
					await adapter().update({
						model: "contentItem",
						where: [{ field: "id", value: source.id }],
						update: { publishAt: new Date(future) },
					});
				}
				return originalFindMany(input);
			});
		const result = await getContentItemsByRelation(
			adapter(),
			"article",
			{ field: "related", targetId: target.id, view: "content" },
			policy,
		);
		expect(result.items).toEqual([]);
		spy.mockRestore();
	});

	it("rejects request dispatch and invalid limits and policies", async () => {
		const { backend, ops } = setup();
		await expect(
			backend
				.forRequest(new Request("http://localhost/api"))
				.operations.cms.dispatchDueContent({}),
		).rejects.toMatchObject({ statusCode: 403 });
		await expect(ops.dispatchDueContent({ limit: 101 })).rejects.toThrow();
		expect(() =>
			cmsBackendPlugin({
				contentTypes: [
					{
						name: "Invalid",
						slug: "invalid",
						schema,
						publication: { ...policy, stateField: "missing" },
					},
				],
			}),
		).toThrow("Invalid publication policy");
	});

	it("rolls back content if revision persistence fails and reports postcommit revalidation failures", async () => {
		const { ops, create, adapter } = setup({
			onAfterPublishContent: () => {
				throw new Error("cache offline");
			},
		});
		const item = await create("rollback");
		const originalTransaction = adapter().transaction.bind(adapter());
		adapter().transaction = ((callback) =>
			originalTransaction(async (tx) => {
				const originalCreate = tx.create.bind(tx);
				tx.create = ((input: any) =>
					input.model === "contentRevision"
						? Promise.reject(new Error("revision offline"))
						: originalCreate(input)) as typeof tx.create;
				return callback(tx);
			})) as Adapter["transaction"];
		const failed = await ops.dispatchDueContent({});
		expect(failed.failures).toMatchObject([
			{ id: item.id, published: false, message: "revision offline" },
		]);
		expect(
			(await ops.getContentItem({ typeSlug: "article", id: item.id }))
				.parsedData.status,
		).toBe("scheduled");
		adapter().transaction = originalTransaction;
		const retried = await ops.dispatchDueContent({});
		expect(retried.published).toEqual([item.id]);
		expect(retried.failures).toMatchObject([
			{ id: item.id, published: true, message: "cache offline" },
		]);
		expect((await ops.dispatchDueContent({})).published).toEqual([]);
	});

	it("uses a bounded stable cursor so persistent failures cannot starve later due items", async () => {
		const { ops, create, adapter } = setup({
			onBeforeUpdateContent: (id) => {
				if (id === "a") throw new Error("denied");
			},
		});
		await create("seed", "draft", null);
		const [type] = await adapter().findMany<{ id: string }>({
			model: "contentType",
			where: [{ field: "slug", value: "article" }],
		});
		const mixedCaseIds = ["a", "B", "c"];
		for (const id of mixedCaseIds) {
			await adapter().create({
				model: "contentItem",
				forceAllowId: true,
				data: {
					id,
					contentTypeId: type!.id,
					slug: id,
					data: JSON.stringify({ title: id, status: "scheduled" }),
					publishAt: new Date(due),
					createdAt: new Date(),
					updatedAt: new Date(),
				},
			});
		}
		const ids: string[] = [];
		let after: string | undefined;
		do {
			const run = await ops.dispatchDueContent({ limit: 1, after });
			expect(run.scanned).toBeLessThanOrEqual(1);
			ids.push(...run.published, ...run.failures.map((failure) => failure.id));
			after = run.nextCursor ?? undefined;
		} while (after);
		expect(ids).toEqual(
			[...mixedCaseIds].sort((left, right) => left.localeCompare(right)),
		);
		expect(await adapter().count({ model: "contentItem" })).toBe(4);
		for (const id of mixedCaseIds) {
			expect(
				(await ops.getContentItem({ typeSlug: "article", id })).parsedData
					.status,
			).toBe(id === "a" ? "scheduled" : "published");
		}
	});
});
