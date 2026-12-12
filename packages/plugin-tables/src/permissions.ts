import { definePermissions, permission } from "@btst/stack/authorization";
import { project, target } from "./schemas";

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
