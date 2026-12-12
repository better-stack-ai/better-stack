import { definePermissions, permission } from "@btst/stack/authorization";
import { z } from "zod";

const project = z.object({ projectId: z.string() });
const target = project.extend({ table: z.string() });

export const tablesPermissions = definePermissions("tables", {
	tables: {
		list: permission(project),
		create: permission(target),
	},

	records: {
		query: permission(target),
		update: permission(target),
		delete: permission(target),
		create: permission(target),
	},
});
