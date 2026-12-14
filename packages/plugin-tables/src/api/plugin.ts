import { defineBackendPlugin, createEndpoint } from "@btst/stack/plugins/api";
import { tablesSchema } from "../db";
import {
	definition,
	project,
	record,
	query,
	patch,
	recordId,
} from "../schemas";
import { tablesOperations, type TablesOptions } from "./operations";

export const tablesBackendPlugin = (options: TablesOptions) =>
	defineBackendPlugin({
		id: "tables",
		dbPlugin: tablesSchema,
		operations: (adapter, context) =>
			tablesOperations(adapter, options, context?.auth),
		routes: (_adapter, _context, operations) => ({
			listTables: createEndpoint(
				"/tables",
				{ method: "GET", query: project, requireRequest: true },
				operations.listTables.route((ctx) => ctx.query),
			),
			createTable: createEndpoint(
				"/tables",
				{ method: "POST", body: definition, requireRequest: true },
				operations.createTable.route((ctx) => ctx.body),
			),
			createRecord: createEndpoint(
				"/tables/records",
				{ method: "POST", body: record, requireRequest: true },
				operations.createRecord.route((ctx) => ctx.body),
			),
			queryRecords: createEndpoint(
				"/tables/query",
				{ method: "POST", body: query, requireRequest: true },
				operations.queryRecords.route((ctx) => ctx.body),
			),
			updateRecord: createEndpoint(
				"/tables/records",
				{ method: "PATCH", body: patch, requireRequest: true },
				operations.updateRecord.route((ctx) => ctx.body),
			),
			deleteRecord: createEndpoint(
				"/tables/records",
				{ method: "DELETE", body: recordId, requireRequest: true },
				operations.deleteRecord.route((ctx) => ctx.body),
			),
		}),
	});

export type TablesApiRouter = ReturnType<
	ReturnType<typeof tablesBackendPlugin>["routes"]
>;
