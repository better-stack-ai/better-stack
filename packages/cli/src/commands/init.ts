import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
	cancel,
	confirm,
	intro,
	isCancel,
	multiselect,
	outro,
	select,
	text,
} from "@clack/prompts";
import { Command, InvalidOptionArgumentError } from "commander";
import {
	ADAPTERS,
	DEFAULT_PLUGIN_SELECTION,
	PLUGINS,
	PLUGIN_ROUTES,
} from "../utils/constants";
import { detectAlias } from "../utils/detect-alias";
import { detectCssFile } from "../utils/detect-css-file";
import { detectFramework } from "../utils/detect-framework";
import { detectShadcnConfig } from "../utils/detect-shadcn-config";
import { normalizePlugins } from "../utils/normalize-plugins";
import { detectPackageManager } from "../utils/detect-package-manager";
import { detectProjectShape } from "../utils/detect-project-shape";
import { writePlannedFiles, type ConflictPolicy } from "../utils/file-writer";
import { patchCssImports } from "../utils/css-patcher";
import { patchLayoutWithQueryClientProvider } from "../utils/layout-patcher";
import { installInitDependencies } from "../utils/package-installer";
import {
	adapterNeedsGenerate,
	getGenerateHintForAdapter,
	getOutputForAdapter,
	runCliPassthrough,
} from "../utils/passthrough";
import { buildScaffoldPlan } from "../utils/scaffold-plan";
import { collectPrerequisiteWarnings } from "../utils/validate-prerequisites";
import { migrateLegacyNextScaffold } from "../utils/legacy-next-scaffold";
import { planViteSsrConfig } from "../utils/vite-ssr-config";
import type { Adapter, Framework, InitOptions, PluginKey } from "../types";

type InitCliOptions = InitOptions;

function ensureNotCancelled<T>(value: T | symbol): T {
	if (isCancel(value)) {
		cancel("Init cancelled.");
		process.exit(1);
	}
	return value as T;
}

async function detectOrSelectFramework(
	cwd: string,
	options: InitCliOptions,
): Promise<Framework> {
	if (options.framework) return options.framework;

	const detected = await detectFramework(cwd);
	if (options.yes) {
		return detected ?? "nextjs";
	}

	if (detected) {
		const accepted = ensureNotCancelled(
			await confirm({
				message: `Detected framework: ${detected}. Use this?`,
				initialValue: true,
			}),
		);
		if (accepted) return detected;
	}

	return ensureNotCancelled(
		await select({
			message: "Select framework",
			options: [
				{ label: "Next.js (App Router)", value: "nextjs" as const },
				{ label: "React Router v7/v8", value: "react-router" as const },
				{ label: "TanStack Start", value: "tanstack" as const },
			],
		}),
	);
}

async function detectOrSelectAdapter(
	options: InitCliOptions,
): Promise<Adapter> {
	if (options.adapter) return options.adapter;
	if (options.yes) return "memory";
	return ensureNotCancelled(
		await select({
			message: "Select adapter",
			options: ADAPTERS.map((adapter) => ({
				label: adapter.label,
				value: adapter.key,
			})),
		}),
	);
}

async function selectPlugins(options: InitCliOptions): Promise<PluginKey[]> {
	if (options.plugins?.length) {
		return options.plugins;
	}

	if (options.yes) return DEFAULT_PLUGIN_SELECTION;

	const plugins = ensureNotCancelled(
		await multiselect({
			message: "Select plugins to scaffold",
			required: false,
			options: PLUGINS.map((plugin) => ({
				label: plugin.label,
				value: plugin.key,
				hint: plugin.key,
			})),
			initialValues: DEFAULT_PLUGIN_SELECTION,
		}),
	);

	return plugins as PluginKey[];
}

function parsePluginOption(value: string): PluginKey[] {
	const available = PLUGINS.map((plugin) => plugin.key);
	const availableSet = new Set(available);

	if (value.trim().toLowerCase() === "all") {
		return [...available];
	}

	const requested = value
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);

	if (requested.length === 0) {
		throw new InvalidOptionArgumentError(
			"Expected a comma-separated list of plugins or 'all'.",
		);
	}

	const invalid = requested.filter(
		(plugin) => !availableSet.has(plugin as PluginKey),
	);
	if (invalid.length > 0) {
		throw new InvalidOptionArgumentError(
			`Unknown plugin(s): ${invalid.join(", ")}. Valid: ${available.join(", ")}`,
		);
	}

	return Array.from(new Set(requested)) as PluginKey[];
}

async function pickConflictPolicy(
	yes: boolean | undefined,
): Promise<ConflictPolicy> {
	if (yes) return "overwrite";
	const value = ensureNotCancelled(
		await select({
			message: "When generated files already exist",
			options: [
				{ label: "Ask me per file", value: "ask" as const },
				{ label: "Skip existing files", value: "skip" as const },
				{ label: "Overwrite existing files", value: "overwrite" as const },
			],
		}),
	);
	return value;
}

export function createInitCommand() {
	return new Command("init")
		.description("Scaffold BTST into an existing app")
		.option("--framework <framework>", "nextjs | react-router | tanstack")
		.option(
			"--adapter <adapter>",
			"memory | prisma | drizzle | kysely | mongodb",
		)
		.option(
			"--plugins <plugins>",
			"Comma-separated plugin keys (use better-auth-ui for auth + account with an existing Better Auth backend), or 'all'",
			parsePluginOption,
		)
		.option("--skip-install", "Skip dependency install")
		.option("--cwd <path>", "Target project directory")
		.option("--yes", "Accept defaults and skip prompts")
		.action(async (rawOptions: InitCliOptions) => {
			intro("Running @btst/codegen init");

			const cwd = resolve(rawOptions.cwd ?? process.cwd());
			try {
				await access(resolve(cwd, "package.json"));
			} catch {
				cancel(`No package.json found in ${cwd}`);
				process.exit(1);
			}

			const framework = await detectOrSelectFramework(cwd, rawOptions);
			const shape = await detectProjectShape(cwd, framework);
			if (!shape.ok) {
				cancel(
					`Project does not match expected ${framework} shape. Missing: ${shape.missingPaths.join(", ")}`,
				);
				process.exit(1);
			}

			const packageManager = await detectPackageManager(cwd);
			const adapter = await detectOrSelectAdapter(rawOptions);
			const shadcnConfig = await detectShadcnConfig(cwd);
			const alias = shadcnConfig?.alias ?? (await detectAlias(cwd));
			const rawSelectedPlugins = await selectPlugins(rawOptions);

			// Ensure CMS-backed plugins have their storage dependency registered.
			const selectedPlugins = normalizePlugins(rawSelectedPlugins);

			let cssFile =
				shadcnConfig?.cssFile ?? (await detectCssFile(cwd, framework));
			if (!cssFile) {
				cssFile = rawOptions.yes
					? framework === "nextjs"
						? "app/globals.css"
						: framework === "react-router"
							? "app/app.css"
							: "src/styles/globals.css"
					: ensureNotCancelled(
							await text({
								message: "Could not detect global CSS file path. Enter it:",
								placeholder: "app/globals.css",
							}),
						);
			} else if (!rawOptions.yes) {
				const keepDetected = ensureNotCancelled(
					await confirm({
						message: `Use detected CSS file ${cssFile}?`,
						initialValue: true,
					}),
				);
				if (!keepDetected) {
					cssFile = ensureNotCancelled(
						await text({
							message: "Enter CSS file path",
							initialValue: cssFile,
						}),
					);
				}
			}

			const conflictPolicy = await pickConflictPolicy(rawOptions.yes);
			const finalCssFile = cssFile as string;
			const packageJson = JSON.parse(
				await readFile(resolve(cwd, "package.json"), "utf8"),
			);
			const plan = await buildScaffoldPlan({
				framework,
				adapter,
				plugins: selectedPlugins,
				alias,
				cssFile: finalCssFile,
				hasTailwindTurbopack: Boolean(
					packageJson.dependencies?.["@tailwindcss/turbopack"] ||
						packageJson.devDependencies?.["@tailwindcss/turbopack"],
				),
			});
			const removedLegacyFiles =
				framework === "nextjs"
					? await migrateLegacyNextScaffold(cwd, plan.files, conflictPolicy)
					: [];
			const vitePatch =
				framework === "nextjs" ? {} : await planViteSsrConfig(cwd);
			if (vitePatch.warning) console.warn(`\n${vitePatch.warning}\n`);

			const writeResult = await writePlannedFiles(
				cwd,
				vitePatch.file ? [vitePatch.file, ...plan.files] : plan.files,
				conflictPolicy,
			);
			if (vitePatch.file && writeResult.skipped.includes(vitePatch.file.path)) {
				console.warn(
					'Vite SSR configuration was skipped. Add ssr: { noExternal: ["lucide-react"] }, preserving existing settings, before running SSR.',
				);
			}
			const cssPatch = await patchCssImports(
				cwd,
				plan.cssPatchTarget,
				plan.cssImports,
			);
			const layoutPatch =
				framework === "nextjs"
					? { updated: false as const }
					: await patchLayoutWithQueryClientProvider(
							cwd,
							plan.layoutPatchTarget,
							alias,
							selectedPlugins.includes("ai-chat"),
						);

			await installInitDependencies({
				cwd,
				packageManager,
				adapter,
				plugins: selectedPlugins,
				skipInstall: rawOptions.skipInstall,
			});

			if (layoutPatch.warning) {
				console.warn(`\n${layoutPatch.warning}\n`);
			}

			const prerequisiteWarnings = await collectPrerequisiteWarnings(cwd);
			if (prerequisiteWarnings.length > 0) {
				console.warn("\nWarnings:");
				for (const warning of prerequisiteWarnings) {
					console.warn(`- ${warning}`);
				}
			}

			if (adapterNeedsGenerate(adapter)) {
				const fallbackStackPath =
					framework === "react-router"
						? "app/lib/stack.ts"
						: framework === "tanstack"
							? "src/lib/stack.ts"
							: plan.files.some((file) => file.path.startsWith("src/"))
								? "src/lib/stack.ts"
								: "lib/stack.ts";
				const stackPath =
					plan.files.find((file) => file.path.endsWith("lib/stack.ts"))?.path ??
					fallbackStackPath;
				const hint = getGenerateHintForAdapter(adapter, stackPath);
				if (hint) {
					const runNow = rawOptions.yes
						? false
						: ensureNotCancelled(
								await confirm({
									message: `Run generate now? (${hint})`,
									initialValue: true,
								}),
							);
					if (runNow) {
						const orm = ADAPTERS.find(
							(item) => item.key === adapter,
						)?.ormForGenerate;
						const outputPath = getOutputForAdapter(adapter);
						const args = orm
							? [
									`--orm=${orm}`,
									`--config=${stackPath}`,
									...(outputPath ? [`--output=${outputPath}`] : []),
								]
							: [`--config=${stackPath}`];
						const exitCode = await runCliPassthrough({
							cwd,
							command: "generate",
							args,
						});
						if (exitCode !== 0) {
							process.exitCode = exitCode;
						}
					}
				}
			}

			const layoutStatus =
				framework === "nextjs"
					? `yes (generated ${plan.pagesLayoutPath ?? "app/(request)/pages/layout.tsx"})`
					: layoutPatch.updated
						? "yes"
						: layoutPatch.warning
							? "manual action may be needed"
							: "yes (already patched)";

			const scaffoldedRoutes = selectedPlugins.flatMap(
				(p) => PLUGIN_ROUTES[p] ?? [],
			);
			const routesList =
				scaffoldedRoutes.length > 0
					? `\nAvailable routes:\n${scaffoldedRoutes.map((r) => `  ${r}`).join("\n")}\n`
					: "";
			const nextSteps = [
				selectedPlugins.includes("tables") &&
					"- Tables denies requests by default. Configure serverAuth, tablesPermissions and a project access policy. See https://www.better-stack.ai/docs/plugins/tables",
				scaffoldedRoutes.some((route) => route.startsWith("/pages/")) &&
					"- Verify routes under /pages/*",
				"- Run your build",
				"- Use npx @btst/codegen generate or npx @btst/codegen migrate as needed",
			]
				.filter(Boolean)
				.join("\n");

			outro(`BTST init complete.
Files written: ${writeResult.written.length}
Files skipped: ${writeResult.skipped.length}
Legacy Next.js files removed: ${removedLegacyFiles.length}
CSS updated: ${cssPatch.updated ? "yes" : "no"}
Layout patched: ${layoutStatus}
${routesList}
Next steps:
${nextSteps}

Tip: Using an AI coding agent (Cursor, Claude Code, VS Code, OpenAI Codex etc.)? Install the BTST skill so your agent understands the plugin system out of the box:
  npx skills@latest add better-stack-ai/better-stack/.agents/skills/btst-integration
`);
		});
}
