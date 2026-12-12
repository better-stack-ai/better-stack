import type { DBAdapter as Adapter } from "@btst/db";
import type { Table, Values } from "../schemas";
import { decodeTable, type StoredTable, type StoredRecord } from "./getters";

/** Lower-level writes require caller-side validation and authorization. */
export async function insertTable(adapter: Adapter, input: Omit<Table, "id">) {
	const table = await adapter.create<StoredTable>({
		model: "tableDefinition",
		data: {
			...input,
			key: JSON.stringify([input.projectId, input.table]),
			fields: JSON.stringify(input.fields),
		},
	});
	return decodeTable(table);
}

export async function insertRecord(
	adapter: Adapter,
	tableId: string,
	values: Values,
) {
	return adapter.create<StoredRecord>({
		model: "tableRecord",
		data: { tableId, payload: JSON.stringify(values), version: 1 },
	});
}

// Match the authorized version in the write, so changed records require a new decision.
function snapshot(row: StoredRecord) {
	return [
		{ field: "tableId", value: row.tableId },
		{ field: "id", value: row.id },
		{ field: "version", value: row.version },
	];
}

export async function replaceRecord(
	adapter: Adapter,
	row: StoredRecord,
	values: Values,
) {
	return adapter.updateMany({
		model: "tableRecord",
		where: snapshot(row),
		update: { payload: JSON.stringify(values), version: row.version + 1 },
	});
}

export async function removeRecord(adapter: Adapter, row: StoredRecord) {
	return adapter.deleteMany({ model: "tableRecord", where: snapshot(row) });
}
