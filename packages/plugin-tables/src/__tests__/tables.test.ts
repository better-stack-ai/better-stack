import { DatabaseSync } from "node:sqlite";
import { createKyselyAdapter as openDatabase } from "@better-auth/kysely-adapter";
import { createKyselyAdapter } from "@btst/adapter-kysely";
import { createMemoryAdapter } from "@btst/adapter-memory";
import { z } from "zod";
import { defineAuthorization } from "@btst/stack/authorization";
import { createServerAuth } from "@btst/stack/authorization/server";
import { createBackendStack } from "@btst/stack/api";
import { getMigrations } from "better-auth/db/migration";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
	tablesBackendPlugin,
	tablesPermissions,
	tablesSchema,
	type TablesOptions,
	type Values,
} from "../api";

const products = { projectId: "warehouse", table: "Products" };
const fields = {
	name: { type: "text", required: true },
	cost: { type: "number" },
} as const;

const postgresUrl = process.env.BTST_TABLES_POSTGRES_URL;
const drivers = ["memory", "sqlite"];
if (postgresUrl) drivers.push("postgres");

function testDatabase(driver: string) {
	if (driver === "sqlite") {
		const database = new DatabaseSync(":memory:");
		onTestFinished(() => database.close());
		return database;
	}
	const db = new Kysely({
		dialect: new PostgresDialect({
			pool: new Pool({ connectionString: postgresUrl }),
		}),
	});
	const schemaName = `tables_${crypto.randomUUID().replaceAll("-", "")}`;
	onTestFinished(async () => {
		try {
			await db.schema.dropSchema(schemaName).ifExists().cascade().execute();
		} finally {
			await db.destroy();
		}
	});
	return { db, type: "postgres" as const, schemaName };
}

describe.each(drivers)("%s tables", (driver) => {
	async function setup(access: TablesOptions["access"] = () => false) {
		const plugins = { tables: tablesBackendPlugin({ access }) };
		const basePath = "/api";
		const authorization = defineAuthorization({
			identity: z.object({ id: z.string() }),
			permissions: [tablesPermissions],
			rules: ({ tables }) => [
				tables.tables.list.when(() => true),
				tables.records.query.when(
					({ facts }) =>
						facts.projectId === "warehouse" && facts.table !== "Restricted",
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
		const database = testDatabase(driver);
		const migrations = await getMigrations({
			database,
			plugins: [{ id: "tables", schema: tablesSchema.schema }],
		});
		await migrations.runMigrations();
		const { kysely, databaseType } = await openDatabase({ database });
		if (!kysely || !databaseType) throw new Error(`Cannot open ${driver}`);
		return createBackendStack({
			plugins,
			auth,
			basePath,
			adapter: (schema) =>
				createKyselyAdapter(kysely, schema, { type: databaseType })({}),
		});
	}

	it("keeps same-named tables independent and protects definitions from direct calls", async () => {
		const stack = await setup();
		const tables = stack.trusted.tables;
		const second = createBackendStack({
			basePath: "/api",
			adapter: () => stack.adapter,
			plugins: { tables: tablesBackendPlugin({ access: () => false }) },
		});
		const attempts = await Promise.allSettled([
			tables.createTable({ ...products, fields }),
			second.trusted.tables.createTable({ ...products, fields }),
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
		if (driver !== "memory") {
			// Another server inserts the same key after the preliminary read.
			const read = vi
				.spyOn(stack.adapter, "findOne")
				.mockResolvedValueOnce(null);
			// A failed statement aborts the caller's PostgreSQL transaction.
			if (driver === "postgres")
				read.mockRejectedValueOnce(new Error("Transaction aborted"));
			await expect(
				tables.createTable({ ...products, fields }),
			).rejects.toMatchObject({ statusCode: 409, code: "TABLE_EXISTS" });
		}
		const response = await stack.handler(
			new Request("https://test.local/api/tables?projectId=warehouse"),
		);
		expect(response.status).toBe(403);
	});

	it("preserves unrelated insert errors even when a second read would fail", async () => {
		const stack = await setup();
		const error = Object.assign(new Error("Primary key conflict"), {
			code: "23505",
			constraint: "tableDefinition_pkey",
		});
		vi.spyOn(stack.adapter, "create").mockRejectedValueOnce(error);
		vi.spyOn(stack.adapter, "findOne")
			.mockResolvedValueOnce(null)
			.mockRejectedValueOnce(new Error("Transaction aborted"));
		await expect(
			stack.trusted.tables.createTable({ ...products, fields }),
		).rejects.toBe(error);
	});

	it("rejects unsafe database identifiers at the request boundary", async () => {
		const stack = await setup(() => ({}));
		const response = await stack.handler(
			new Request("https://test.local/api/tables?projectId=warehouse%00"),
		);
		expect(response.status).toBe(400);
	});

	it("rejects padded field keys instead of overwriting definitions, data or filters", async () => {
		const tables = (await setup()).trusted.tables;
		await expect(
			tables.createTable({
				...products,
				fields: { ...fields, " cost": { type: "text" } },
			}),
		).rejects.toBeInstanceOf(z.ZodError);
		await tables.createTable({ ...products, fields });
		const values = { name: "Paper", cost: 2, "cost ": 9 };
		await expect(
			tables.createRecord({ ...products, values }),
		).rejects.toBeInstanceOf(z.ZodError);
		await expect(
			tables.queryRecords({ ...products, where: values }),
		).rejects.toBeInstanceOf(z.ZodError);
	});

	it("applies linked-table permissions to server defaults and explicit references", async () => {
		const restricted = { ...products, table: "Restricted" };
		let defaultId: string;
		const stack = await setup(({ table }) =>
			table === products.table ? { defaults: { supplier: defaultId } } : {},
		);
		const admin = stack.trusted.tables;
		await admin.createTable({ ...restricted, fields });
		const supplier = await admin.createRecord({
			...restricted,
			values: { name: "Secret" },
		});
		defaultId = supplier.id;
		await admin.createTable({
			...products,
			fields: { supplier: { type: "reference", table: restricted.table } },
		});
		const ops = stack.forRequest(new Request("https://test.local")).operations
			.tables;
		const attempts: Values[] = [{}, { supplier: supplier.id }];
		for (const values of attempts) {
			await expect(
				ops.createRecord({ ...products, values }),
			).rejects.toMatchObject({ statusCode: 403 });
		}
		await expect(
			ops.queryRecords({ ...products, include: ["supplier"] }),
		).rejects.toMatchObject({ statusCode: 403 });
		expect((await admin.queryRecords(products)).rows).toEqual([]);
	});

	it("validates server defaults against the table definition", async () => {
		const stack = await setup(() => ({ defaults: { owner: "alex" } }));
		await stack.trusted.tables.createTable({ ...products, fields });
		const ops = stack.forRequest(new Request("https://test.local")).operations
			.tables;
		await expect(
			ops.createRecord({ ...products, values: { name: "Ink" } }),
		).rejects.toMatchObject({ statusCode: 400, code: "INVALID_FIELD" });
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

	it("groups and filters unset fields as null and sorts them after zero and false", async () => {
		const stack = await setup(() => ({
			allow: (row) => row.name !== "Hidden",
		}));
		const admin = stack.trusted.tables;
		await admin.createTable({
			...products,
			fields: { ...fields, active: { type: "boolean" } },
		});
		const records: Values[] = [
			{ name: "Missing" },
			{ name: "Hidden" },
			{ name: "Null", cost: null, active: null },
			{ name: "Free", cost: 0, active: false },
			{ name: "Paid", cost: 1, active: true },
		];
		for (const values of records)
			await admin.createRecord({ ...products, values });
		const ops = stack.forRequest(new Request("https://test.local")).operations
			.tables;
		const result = await ops.queryRecords({
			...products,
			where: { cost: null },
			groupBy: "cost",
		});
		expect(result.groups).toEqual([{ key: null, count: 2 }]);
		expect(result.total).toBe(2);
		const costs = await ops.queryRecords({
			...products,
			sort: { field: "cost", direction: "asc" },
		});
		expect(costs.rows.map((row) => row.values.cost ?? null)).toEqual([
			0,
			1,
			null,
			null,
		]);
		const flags = await ops.queryRecords({
			...products,
			sort: { field: "active", direction: "desc" },
		});
		expect(flags.rows.map((row) => row.values.active ?? null)).toEqual([
			true,
			false,
			null,
			null,
		]);
	});

	it("reports a numeric range error instead of serializing an infinite total as null", async () => {
		const stack = await setup(() => ({}));
		const tables = stack.trusted.tables;
		await tables.createTable({ ...products, fields });
		for (const name of ["Ink", "Paper"])
			await tables.createRecord({ ...products, values: { name, cost: 1e308 } });
		const response = await stack.handler(
			new Request("https://test.local/api/tables/query", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ ...products, sum: "cost" }),
			}),
		);
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ code: "SUM_OUT_OF_RANGE" });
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
		// Commit another write after the authorized read, before the guarded write.
		const update = stack.adapter.updateMany.bind(stack.adapter);
		vi.spyOn(stack.adapter, "updateMany").mockImplementationOnce(
			async (args) => {
				await admin.updateRecord({ ...products, id, values: { cost: 120 } });
				return update(args);
			},
		);
		await expect(
			ops.updateRecord({ ...products, id, values: { cost: 10 } }),
		).rejects.toMatchObject({ statusCode: 409 });
		await expect(ops.deleteRecord({ ...products, id })).rejects.toMatchObject({
			statusCode: 403,
		});
		await admin.updateRecord({ ...products, id, values: { cost: 20 } });
		const remove = stack.adapter.deleteMany.bind(stack.adapter);
		vi.spyOn(stack.adapter, "deleteMany").mockImplementationOnce(
			async (args) => {
				await admin.updateRecord({ ...products, id, values: { cost: 30 } });
				return remove(args);
			},
		);
		await expect(ops.deleteRecord({ ...products, id })).rejects.toMatchObject({
			statusCode: 409,
		});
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
