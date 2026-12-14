import type { DBAdapter as Adapter } from "@btst/db";
import type { Table } from "../schemas";

export type StoredTable = Omit<Table, "fields"> & {
	fields: string;
	key: string;
};

export function decodeTable({
	id,
	projectId,
	table,
	fields,
}: StoredTable): Table {
	return { id, projectId, table, fields: JSON.parse(fields) };
}

export async function getTable(
	adapter: Adapter,
	projectId: string,
	table: string,
) {
	const row = await adapter.findOne<StoredTable>({
		model: "tableDefinition",
		where: [{ field: "key", value: JSON.stringify([projectId, table]) }],
	});
	return row && decodeTable(row);
}

export async function listTables(adapter: Adapter, projectId: string) {
	const query = {
		model: "tableDefinition",
		where: [{ field: "projectId", value: projectId }],
	};
	const limit = await adapter.count(query);
	if (!limit) return [];
	const rows = await adapter.findMany<StoredTable>({ ...query, limit });
	return rows.map(decodeTable);
}

export type StoredRecord = {
	id: string;
	tableId: string;
	payload: string;
	version: number;
};

export async function listRecords(adapter: Adapter, tableId: string) {
	const query = {
		model: "tableRecord",
		where: [{ field: "tableId", value: tableId }],
	};
	const limit = await adapter.count(query);
	if (!limit) return [];
	return adapter.findMany<StoredRecord>({ ...query, limit });
}

export async function findRecord(
	adapter: Adapter,
	tableId: string,
	id: string,
) {
	return adapter.findOne<StoredRecord>({
		model: "tableRecord",
		where: [
			{ field: "tableId", value: tableId },
			{ field: "id", value: id },
		],
	});
}
