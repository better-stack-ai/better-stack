import { DatabaseSync } from "node:sqlite";
import { createKyselyAdapter as openDatabase } from "@better-auth/kysely-adapter";
import { createKyselyAdapter } from "@btst/adapter-kysely";
import { createMemoryAdapter } from "@btst/adapter-memory";
import { z } from "zod";
import { defineAuthorization } from "@btst/stack/authorization";
import { createServerAuth } from "@btst/stack/authorization/server";
import { createBackendStack } from "@btst/stack/api";
import { getMigrations } from "better-auth/db/migration";
import { afterEach, describe, expect, it } from "vitest";
import {
	tablesBackendPlugin,
	tablesPermissions,
	tablesSchema,
	type TablesOptions,
} from "../api";

const products = { projectId: "warehouse", table: "Products" };
const fields = {
	name: { type: "text", required: true },
	cost: { type: "number" },
} as const;

describe.each(["memory", "sqlite"])("%s tables", (driver) => {
	let database: DatabaseSync | undefined;
	afterEach(() => database?.close());

	async function setup(access: TablesOptions["access"] = () => false) {
		const plugins = { tables: tablesBackendPlugin({ access }) };
		const basePath = "/api";
		const authorization = defineAuthorization({
			identity: z.object({ id: z.string() }),
			permissions: [tablesPermissions],
			rules: ({ tables }) => [
				tables.tables.list.when(() => true),
				tables.records.query.when(
					({ facts }) => facts.projectId === "warehouse",
				),
				tables.records.create.when(() => true),
				tables.records.update.when(() => true),
				tables.records.delete.when(() => true),
			],
		});
		const auth = createServerAuth({
			authorization,
			getIdentity: () => ({ id: "alex" }),
		});
		if (driver === "memory") {
			return createBackendStack({
				plugins,
				auth,
				basePath,
				adapter: (schema) => createMemoryAdapter(schema)({}),
			});
		}
		database = new DatabaseSync(":memory:");
		const migrations = await getMigrations({
			database,
			plugins: [{ id: "tables", schema: tablesSchema.schema }],
		});
		await migrations.runMigrations();
		const { kysely } = await openDatabase({ database });
		if (!kysely) throw new Error("Cannot open SQLite");
		return createBackendStack({
			plugins,
			auth,
			basePath,
			adapter: (schema) =>
				createKyselyAdapter(kysely, schema, { type: "sqlite" })({}),
		});
	}

	it("keeps same-named tables independent and protects definitions from direct calls", async () => {
		const stack = await setup();
		const tables = stack.trusted.tables;
		const attempts = await Promise.allSettled([
			tables.createTable({ ...products, fields }),
			tables.createTable({ ...products, fields }),
		]);
		expect(
			attempts.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			attempts.find((result) => result.status === "rejected")?.reason,
		).toMatchObject({ statusCode: 409 });
		await tables.createTable({
			...products,
			projectId: "shop",
			fields: { price: { type: "number" } },
		});
		expect(await tables.listTables({ projectId: "warehouse" })).toMatchObject([
			{ ...products, fields },
		]);
		await expect(
			tables.createTable({ ...products, fields }),
		).rejects.toMatchObject({ statusCode: 409 });
		const response = await stack.handler(
			new Request("https://test.local/api/tables?projectId=warehouse"),
		);
		expect(response.status).toBe(403);
	});

	it("restricts fields on writes and rows before filtering, sorting and totals", async () => {
		const stack = await setup(({ identity, action }) => {
			const id = identity?.id;
			if (!id || action === "listTables") return false;
			return {
				read: ["name", "amount"],
				write: ["name", "amount"],
				defaults: { owner: id },
				allow: (values) => values.owner === id,
			};
		});
		const expenses = { ...products, table: "Expenses" };
		const admin = stack.trusted.tables;
		await admin.createTable({
			...expenses,
			fields: {
				...fields,
				amount: { type: "number" },
				owner: { type: "text", required: true },
			},
		});
		await admin.createRecord({
			...expenses,
			values: { name: "Private", amount: 999, owner: "sam" },
		});
		const request = new Request("https://test.local");
		const ops = stack.forRequest(request).operations.tables;
		await ops.createRecord({
			...expenses,
			values: { name: "Meal", amount: 25 },
		});
		await ops.createRecord({
			...expenses,
			values: { name: "Hotel", amount: 150 },
		});
		await expect(
			ops.queryRecords({ ...expenses, projectId: "denied" }),
		).rejects.toMatchObject({ statusCode: 403 });
		const result = await ops.queryRecords({
			...expenses,
			sort: { field: "amount", direction: "desc" },
			limit: 1,
			sum: "amount",
		});
		expect(result.total).toBe(2);
		expect(result.sum).toBe(175);
		expect(result.rows.map((row) => row.values)).toEqual([
			{ name: "Hotel", amount: 150 },
		]);
		await expect(
			ops.queryRecords({ ...expenses, where: { owner: "sam" } }),
		).rejects.toMatchObject({ statusCode: 403 });
		await expect(
			ops.createRecord({ ...expenses, values: { name: "Meal", owner: "sam" } }),
		).rejects.toMatchObject({ statusCode: 403 });
		await expect(
			ops.createRecord({ ...expenses, values: { name: "Meal", amount: "1" } }),
		).rejects.toMatchObject({ statusCode: 400 });
		await expect(
			ops.queryRecords({ ...expenses, sum: "cost" }),
		).rejects.toMatchObject({ statusCode: 403 });
	});

	it("checks existing and proposed records and refuses stale writes", async () => {
		const stack = await setup(() => ({
			allow: (values) => Number(values.cost) < 100,
		}));
		const admin = stack.trusted.tables;
		const ops = stack.forRequest(new Request("https://test.local")).operations
			.tables;
		await admin.createTable({ ...products, fields });
		const { id } = await admin.createRecord({
			...products,
			values: { name: "Ink", cost: 5 },
		});
		const expensive = await admin.createRecord({
			...products,
			values: { name: "Printer", cost: 180 },
		});
		await expect(
			ops.updateRecord({ ...products, id: expensive.id, values: { cost: 1 } }),
		).rejects.toMatchObject({ statusCode: 403 });
		await expect(
			ops.deleteRecord({ ...products, id: expensive.id }),
		).rejects.toMatchObject({ statusCode: 403 });
		await expect(
			ops.updateRecord({ ...products, id, values: { cost: 500 } }),
		).rejects.toMatchObject({ statusCode: 403 });
		const updates = await Promise.allSettled(
			[10, 20].map((cost) =>
				ops.updateRecord({ ...products, id, values: { cost } }),
			),
		);
		expect(
			updates.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			updates.find((result) => result.status === "rejected")?.reason,
		).toMatchObject({ statusCode: 409 });
		await ops.deleteRecord({ ...products, id });
		expect((await admin.queryRecords(products)).rows).toEqual([expensive]);
	});

	it("sums deliveries by product and applies a separate policy when following references", async () => {
		const stack = await setup(({ table }) =>
			table === "Products"
				? { read: ["name"], allow: (row) => row.name === "Ink" }
				: {},
		);
		const admin = stack.trusted.tables;
		const ops = stack.forRequest(new Request("https://test.local")).operations
			.tables;
		const movements = { ...products, table: "Stock Movements" };
		await admin.createTable({ ...products, fields });
		await admin.createTable({
			...movements,
			fields: {
				product: { type: "reference", table: "Products" },
				quantity: { type: "number" },
			},
		});
		const ink = await admin.createRecord({
			...products,
			values: { name: "Ink", cost: 2 },
		});
		const paper = await admin.createRecord({
			...products,
			values: { name: "Paper", cost: 4 },
		});
		await admin.createRecord({
			...movements,
			values: { product: ink.id, quantity: 4 },
		});
		await admin.createRecord({
			...movements,
			values: { product: ink.id, quantity: 6 },
		});
		await admin.createRecord({
			...movements,
			values: { product: paper.id, quantity: 8 },
		});
		const result = await ops.queryRecords({
			...movements,
			groupBy: "product",
			sum: "quantity",
			include: ["product"],
			sort: { field: "quantity", direction: "asc" },
		});
		expect(result.groups).toEqual([
			{ key: ink.id, count: 2, sum: 10 },
			{ key: paper.id, count: 1, sum: 8 },
		]);
		expect(result.rows[0]?.related?.product).toEqual({
			id: ink.id,
			values: { name: "Ink" },
		});
		expect(result.rows[2]?.related?.product).toBeNull();
		await expect(
			ops.createRecord({
				...movements,
				values: { product: paper.id, quantity: 5 },
			}),
		).rejects.toMatchObject({ statusCode: 403 });
		await expect(
			admin.createRecord({
				...movements,
				values: { product: "missing", quantity: 5 },
			}),
		).rejects.toMatchObject({ statusCode: 403 });
	});
});
