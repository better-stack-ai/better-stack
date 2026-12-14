import { tablesPermissions } from "@btst/plugin-tables/permissions";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");
root.textContent = Object.keys(tablesPermissions).join(", ");
