import type { DBAdapter as Adapter } from "@btst/db";
import {
	defineOperation,
	OperationHttpError,
	type OperationContext,
} from "@btst/stack/plugins/api";
import { tablesPermissions as permissions } from "../permissions";
import {
	definition,
	isDatabaseText,
	project,
	query,
	record,
	patch,
	recordId,
	type Table,
	type Target,
	type Values,
	type TableRecord,
} from "../schemas";
import {
	getTable,
	listTables,
	listRecords,
	findRecord,
	type StoredRecord,
} from "./getters";
import {
	insertTable,
	insertRecord,
	replaceRecord,
	removeRecord,
} from "./mutations";

type Context = Pick<OperationContext<unknown, unknown>, "identity" | "request">;

type Action =
	| "createTable"
	| "listTables"
	| "createRecord"
	| "queryRecords"
	| "updateRecord"
	| "deleteRecord";

/** Per-action limits derived from the authenticated request. */
export type RecordAccess = {
	/** Fields returned by the operation and available in filters and summaries. */
	read?: readonly string[];
	/** Fields accepted from the caller on create and update. */
	write?: readonly string[];
	/** Server-supplied values for new records. Exclude these from write to bind ownership. */
	defaults?: Values;
	/** Accept a stored record or proposed replacement only if this returns true. */
	allow?: (values: Readonly<Values>) => boolean;
};

/** Enforce project, table, field and row access in addition to BTST permissions. */
export type TablesOptions = {
	/** Return false to deny, or a policy limiting this operation. {} permits every record and field. */
	access: (
		context: Required<Context> & {
			action: Action;
			projectId: string;
			table?: string;
		},
	) => false | RecordAccess | Promise<false | RecordAccess>;
};

function forbidden(): never {
	throw new OperationHttpError(403, "Access denied", "TABLES_FORBIDDEN");
}

function invalid(field: string): never {
	throw new OperationHttpError(400, `Invalid field: ${field}`, "INVALID_FIELD");
}

function checkFields(
	table: Table,
	fields: string[],
	allowed?: readonly string[],
) {
	for (const field of fields) {
		if (allowed && !allowed.includes(field)) forbidden();
		if (!Object.hasOwn(table.fields, field)) invalid(field);
	}
}

function validate(table: Table, values: Values, access: RecordAccess) {
	for (const [name, field] of Object.entries(table.fields)) {
		const value = values[name];
		if (value == null) {
			if (field.required) invalid(name);
		} else if (field.type === "reference") {
			if (typeof value !== "string" || !isDatabaseText(value)) invalid(name);
		} else if (field.type === "number") {
			if (!Number.isFinite(value)) invalid(name);
		} else if (typeof value !== (field.type === "text" ? "string" : "boolean"))
			invalid(name);
	}
	if (access.allow && access.allow(values) !== true) forbidden();
}

function visible(values: Values, access: RecordAccess) {
	return Object.fromEntries(
		Object.entries(values).filter(
			([field]) => !access.read || access.read.includes(field),
		),
	);
}

function decode(row: StoredRecord): Values {
	return JSON.parse(row.payload);
}

function totals(rows: TableRecord[], sum?: string) {
	if (!sum) return {};
	const total = rows.reduce(
		(value, row) => value + Number(row.values[sum] ?? 0),
		0,
	);
	if (!Number.isFinite(total))
		throw new OperationHttpError(
			400,
			"Sum is out of range",
			"SUM_OUT_OF_RANGE",
		);
	return { sum: total };
}

function groups(rows: TableRecord[], groupBy: string, sum?: string) {
	const groups = new Map<Values[string], TableRecord[]>();
	for (const row of rows) {
		const key = row.values[groupBy] ?? null;
		const group = groups.get(key);
		if (group) group.push(row);
		else groups.set(key, [row]);
	}
	return Array.from(groups, ([key, group]) => ({
		key,
		count: group.length,
		...totals(group, sum),
	}));
}

// Multiple stacks can share a memory adapter, which lacks unique indexes.
const definingByAdapter = new WeakMap<Adapter, Set<string>>();

export function tablesOperations(
	adapter: Adapter,
	options: TablesOptions,
	auth?: {
		authorize(
			request: Request,
			permission: ReturnType<typeof permissions.records.query>,
		): Promise<unknown>;
	},
) {
	const defining = definingByAdapter.get(adapter) ?? new Set<string>();
	definingByAdapter.set(adapter, defining);
	async function access(
		{ identity, request }: Context,
		action: Action,
		projectId: string,
		table?: string,
	): Promise<RecordAccess> {
		if (!request) return {};
		const policy = await options.access({
			identity,
			request,
			projectId,
			table,
			action,
		});
		if (!policy) forbidden();
		return policy;
	}
	async function resolve(
		ctx: Context,
		action: Action,
		{ projectId, table }: Target,
	) {
		const policy = await access(ctx, action, projectId, table);
		const schema = await getTable(adapter, projectId, table);
		if (!schema)
			throw new OperationHttpError(404, "Table not found", "TABLE_NOT_FOUND");
		return { policy, schema };
	}
	async function resolveReference(
		ctx: Context,
		projectId: string,
		table: string,
	) {
		// Some links come from the host policy, after initial input authorization.
		const target = { projectId, table };
		if (ctx.request && auth)
			await auth.authorize(ctx.request, permissions.records.query(target));
		return resolve(ctx, "queryRecords", target);
	}
	async function checkReferences(ctx: Context, schema: Table, values: Values) {
		for (const [key, id] of Object.entries(values)) {
			const field = schema.fields[key];
			if (field?.type !== "reference") continue;
			const related = await resolveReference(
				ctx,
				schema.projectId,
				field.table,
			);
			if (id == null) continue;
			const row = await findRecord(adapter, related.schema.id, String(id));
			if (
				!row ||
				(related.policy.allow && related.policy.allow(decode(row)) !== true)
			)
				forbidden();
		}
	}
	async function editable(
		ctx: Context,
		action: Action,
		input: Target & { id: string },
	) {
		const { schema, policy } = await resolve(ctx, action, input);
		const row = await findRecord(adapter, schema.id, input.id);
		if (!row || (policy.allow && policy.allow(decode(row)) !== true))
			forbidden();
		return { schema, policy, row };
	}
	function requireWrite(count: number) {
		if (!count)
			throw new OperationHttpError(
				409,
				"Record changed, reload and try again",
				"RECORD_CHANGED",
			);
	}
	const facts = ({ input }: { input: Target }) => ({
		projectId: input.projectId,
		table: input.table,
	});

	return {
		createTable: defineOperation({
			input: definition,
			permission: permissions.tables.create,
			facts,
			execute: async (ctx) => {
				const { projectId, table } = ctx.input;
				await access(ctx, "createTable", projectId, table);
				for (const field of Object.values(ctx.input.fields)) {
					if (
						field.type === "reference" &&
						!(await getTable(adapter, projectId, field.table))
					)
						invalid(field.table);
				}
				const key = JSON.stringify([projectId, table]);
				const exists = new OperationHttpError(
					409,
					"Table already exists",
					"TABLE_EXISTS",
				);
				if (defining.has(key)) throw exists;
				defining.add(key);
				try {
					if (await getTable(adapter, projectId, table)) throw exists;
					try {
						return await insertTable(adapter, ctx.input);
					} catch (error) {
						// A failed insert aborts an enclosing PostgreSQL transaction.
						if (
							error instanceof Error &&
							"code" in error &&
							error.code === "23505"
						) {
							if (
								"constraint" in error &&
								(error.constraint === "tableDefinition_key_key" ||
									error.constraint === "tableDefinition_key_uidx")
							)
								throw exists;
							throw error;
						}
						if (await getTable(adapter, projectId, table).catch(() => null))
							throw exists;
						throw error;
					}
				} finally {
					defining.delete(key);
				}
			},
		}),
		listTables: defineOperation({
			input: project,
			permission: permissions.tables.list,
			facts: ({ input }) => input,
			execute: async (ctx) => {
				await access(ctx, "listTables", ctx.input.projectId);
				return listTables(adapter, ctx.input.projectId);
			},
		}),
		createRecord: defineOperation({
			input: record,
			permission: permissions.records.create,
			facts,
			execute: async (ctx) => {
				const { policy, schema } = await resolve(
					ctx,
					"createRecord",
					ctx.input,
				);
				checkFields(schema, Object.keys(ctx.input.values), policy.write);
				if (policy.defaults) checkFields(schema, Object.keys(policy.defaults));
				const values = { ...policy.defaults, ...ctx.input.values };
				validate(schema, values, policy);
				await checkReferences(ctx, schema, values);
				const row = await insertRecord(adapter, schema.id, values);
				return { id: row.id, values: visible(values, policy) };
			},
		}),
		updateRecord: defineOperation({
			input: patch,
			permission: permissions.records.update,
			facts,
			execute: async (ctx) => {
				const { policy, schema, row } = await editable(
					ctx,
					"updateRecord",
					ctx.input,
				);
				checkFields(schema, Object.keys(ctx.input.values), policy.write);
				const values = { ...decode(row), ...ctx.input.values };
				validate(schema, values, policy);
				await checkReferences(ctx, schema, ctx.input.values);
				requireWrite(await replaceRecord(adapter, row, values));
				return { id: row.id, values: visible(values, policy) };
			},
		}),
		deleteRecord: defineOperation({
			input: recordId,
			permission: permissions.records.delete,
			facts,
			execute: async (ctx) => {
				const { row } = await editable(ctx, "deleteRecord", ctx.input);
				requireWrite(await removeRecord(adapter, row));
				return { id: row.id };
			},
		}),
		queryRecords: defineOperation({
			input: query,
			permission: permissions.records.query,
			facts,
			execute: async (ctx) => {
				const { policy, schema } = await resolve(
					ctx,
					"queryRecords",
					ctx.input,
				);
				const {
					where = {},
					sort,
					offset = 0,
					limit = 100,
					sum,
					groupBy,
					include = [],
				} = ctx.input;
				checkFields(
					schema,
					[
						...Object.keys(where),
						...include,
						...(groupBy ? [groupBy] : []),
						...(sort ? [sort.field] : []),
						...(sum ? [sum] : []),
					],
					policy.read,
				);
				if (sum && schema.fields[sum]?.type !== "number") invalid(sum);
				const relations = [];
				for (const key of new Set(include)) {
					const field = schema.fields[key];
					if (field?.type !== "reference") invalid(key);
					const related = await resolveReference(
						ctx,
						schema.projectId,
						field.table,
					);
					relations.push({ key, related });
				}
				const records = await listRecords(adapter, schema.id);
				const filtered = records
					.map((row) => ({ id: row.id, values: decode(row) }))
					.filter(
						({ values }) =>
							(!policy.allow || policy.allow(values) === true) &&
							Object.entries(where).every(
								([key, value]) => (values[key] ?? null) === value,
							),
					);
				if (sort)
					filtered.sort((left, right) => {
						const a = left.values[sort.field] ?? null;
						const b = right.values[sort.field] ?? null;
						if (a === b) return 0;
						if (a === null) return 1;
						if (b === null) return -1;
						return (a < b ? -1 : 1) * (sort.direction === "asc" ? 1 : -1);
					});
				const rows: (TableRecord & {
					related?: Record<string, TableRecord | null>;
				})[] = filtered
					.slice(offset, offset + limit)
					.map(({ id, values }) => ({ id, values: visible(values, policy) }));
				for (const { key, related } of relations) {
					const links = new Map<string, TableRecord | null>();
					for (const row of rows) {
						const id = row.values[key];
						if (typeof id === "string" && !links.has(id)) {
							const record = await findRecord(adapter, related.schema.id, id);
							const values = record && decode(record);
							links.set(
								id,
								values &&
									(!related.policy.allow ||
										related.policy.allow(values) === true)
									? { id, values: visible(values, related.policy) }
									: null,
							);
						}
						row.related ??= {};
						row.related[key] =
							typeof id === "string" ? (links.get(id) ?? null) : null;
					}
				}
				return {
					rows,
					total: filtered.length,
					...totals(filtered, sum),
					...(groupBy ? { groups: groups(filtered, groupBy, sum) } : {}),
				};
			},
		}),
	};
}
