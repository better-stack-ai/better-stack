import tables = require("@btst/plugin-tables/api");
import permissions = require("@btst/plugin-tables/permissions");

const plugin = tables.tablesBackendPlugin({ access: () => false });
const id: "tables" = plugin.id;
export { id, permissions };
export type Router = tables.TablesApiRouter;
