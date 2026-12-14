import { createDbPlugin } from "@btst/db";

export const tablesSchema = createDbPlugin("tables", {
	tableDefinition: {
		modelName: "tableDefinition",
		fields: {
			key: { type: "string", required: true, unique: true },
			projectId: { type: "string", required: true, index: true },
			table: { type: "string", required: true },
			fields: { type: "string", required: true },
		},
	},

	tableRecord: {
		modelName: "tableRecord",
		fields: {
			tableId: {
				type: "string",
				required: true,
				index: true,
				references: {
					model: "tableDefinition",
					field: "id",
					onDelete: "cascade",
				},
			},
			payload: { type: "string", required: true },
			version: { type: "number", required: true },
		},
	},
});
