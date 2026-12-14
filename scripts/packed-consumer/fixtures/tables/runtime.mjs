import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
for (const load of [require, (name) => import(name)]) {
	const { createBackendStack } = await load("@btst/stack/api");
	const { createMemoryAdapter } = await load("@btst/adapter-memory");
	const { tablesBackendPlugin } = await load("@btst/plugin-tables/api");
	const { tablesPermissions } = await load("@btst/plugin-tables/permissions");
	assert.ok(tablesPermissions);
	const stack = createBackendStack({
		basePath: "/api",
		adapter: (db) => createMemoryAdapter(db)({}),
		plugins: { tables: tablesBackendPlugin({ access: () => false }) },
	});
	const tables = stack.trusted.tables;
	const target = { projectId: "team", table: "tasks" };
	await tables.createTable({
		...target,
		fields: { hours: { type: "number", required: true } },
	});
	await tables.createRecord({ ...target, values: { hours: 4 } });
	const result = await tables.queryRecords({ ...target, sum: "hours" });
	assert.equal(result.total, 1);
	assert.equal(result.sum, 4);
	const request = new Request("https://example.test/api/tables?projectId=team");
	await assert.rejects(
		stack.forRequest(request).operations.tables.queryRecords(target),
		(error) => error.statusCode === 403 || error.statusCode === 401,
	);
}
