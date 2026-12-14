import { createMemoryAdapter } from "@btst/adapter-memory";
import {
	tablesBackendPlugin,
	type TablesOptions,
	type TablesApiRouter,
	type TableRecord,
} from "@btst/plugin-tables/api";
import { createBackendStack } from "@btst/stack/api";

const options: TablesOptions = { access: () => false };
const tables = tablesBackendPlugin(options);
const stack = createBackendStack({
	basePath: "/api",
	plugins: { tables },
	adapter: (db) => createMemoryAdapter(db)({}),
});
export const rows = async (
	projectId: string,
): Promise<readonly TableRecord[]> =>
	(await stack.trusted.tables.queryRecords({ projectId, table: "tasks" })).rows;

// @ts-expect-error request access must be explicit
tablesBackendPlugin({});
export type { TablesApiRouter };
