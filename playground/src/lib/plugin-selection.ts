import { normalizePlugins } from "@btst/codegen/meta";
import type { PluginKey } from "@btst/codegen/meta";

/** Plugins that cannot run honestly in the browser-only playground runtime. */
export const PLAYGROUND_UNSUPPORTED_PLUGINS: Partial<
	Record<PluginKey, string>
> = {
	tables:
		"Tables needs a server to check identity and project permissions. The playground runs in the browser.",
	notifications:
		"Requires authenticated recipient identities and notification authorization rules, which the browser playground does not configure.",
	ecommerce:
		"Requires payment provider credentials, verified webhooks, and isolated transactions, which the browser playground does not provide.",
	affiliate:
		"Requires authenticated affiliate identities, administrator permissions, and isolated transactions, which the browser playground does not provide.",
	crm: "Requires authenticated identities and CRM authorization rules, which the browser playground does not configure.",
	newsletter:
		"Requires server-side email credentials, newsletter authorization rules, and a scheduled campaign dispatcher, which the browser playground does not provide.",
	school:
		"Requires authenticated students and instructors with school authorization rules, which the browser playground does not configure.",
	"feature-flags":
		"Requires administrator authorization rules, which the browser playground does not configure.",
	feedback:
		"Requires authenticated voter identities, administrator authorization rules, and isolated transactions, which the browser playground does not configure.",
	calendar:
		"Requires authenticated host identities and calendar permission rules, which the browser playground does not configure.",
	"form-builder":
		"Requires a database adapter with isolated transactions, which the browser playground does not provide.",
	"better-auth-ui":
		"Requires an existing application-owned Better Auth endpoint, which the browser playground does not provide.",
};

/**
 * Applies auto-inclusion rules to a raw plugin selection:
 * - `ui-builder` requires `cms` (delegated to normalizePlugins)
 * - `route-docs` is always included
 *
 * Used by both the server action (generateProject) and the client-side
 * route preview so the two stay in sync.
 */
export function getEffectivePlugins(selected: PluginKey[]): PluginKey[] {
	const supported = selected.filter(
		(key) => !PLAYGROUND_UNSUPPORTED_PLUGINS[key],
	);
	const normalized = normalizePlugins(supported);
	return normalized.includes("route-docs")
		? normalized
		: ([...normalized, "route-docs"] as PluginKey[]);
}
