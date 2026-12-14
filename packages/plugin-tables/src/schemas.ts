import { z } from "zod";

// PostgreSQL rejects NUL, and drivers can replace unpaired surrogates.
export function isDatabaseText(value: string) {
	return !value.includes("\0") && value.isWellFormed();
}

const name = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.refine(isDatabaseText)
	.refine((s) => !Object.hasOwn(Object.prototype, s) && s !== "prototype");
// Trimming object keys can silently merge two distinct fields.
const fieldKey = z
	.string()
	.refine((s) => s === s.trim(), "Remove whitespace around the field name")
	.pipe(name);
const field = z.union([
	z.strictObject({
		type: z.enum(["text", "number", "boolean"]),
		required: z.boolean().optional(),
	}),
	z.strictObject({
		type: z.literal("reference"),
		table: name,
		required: z.boolean().optional(),
	}),
]);

export const project = z.strictObject({ projectId: name });
export const target = project.extend({ table: name });
export const definition = target.extend({
	fields: z
		.record(fieldKey, field)
		.refine((fields) => Object.keys(fields).length > 0),
});

export type Table = z.infer<typeof definition> & { id: string };

const values = z.record(
	fieldKey,
	z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
export const record = target.extend({ values });
export const query = target.extend({
	where: values.optional(),
	sort: z
		.strictObject({ field: name, direction: z.enum(["asc", "desc"]) })
		.optional(),
	offset: z.number().int().nonnegative().optional(),
	limit: z.number().int().positive().optional(),
	sum: name.optional(),
	groupBy: name.optional(),
	include: z.array(name).optional(),
});

export type Target = z.infer<typeof target>;
export type Values = z.infer<typeof values>;
export type TableRecord = { id: string; values: Values };
export const recordId = target.extend({
	id: z.string().min(1).refine(isDatabaseText),
});
export const patch = recordId.extend({ values });
