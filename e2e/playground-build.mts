import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { generateProject } from "../playground/src/app/actions";
import { buildProjectFiles } from "../playground/src/lib/stackblitz-template";

const framework = process.argv[2];
if (
	framework !== "nextjs" &&
	framework !== "react-router" &&
	framework !== "tanstack"
) {
	throw new Error(
		"Pass a playground framework: nextjs, react-router, or tanstack",
	);
}

const selections =
	framework === "tanstack"
		? (["route-docs", "cms"] as const)
		: (["cms"] as const);
for (const plugin of selections) {
	const plan = await generateProject([plugin], framework, [plugin]);
	const files = buildProjectFiles(
		framework,
		plan.initialPage,
		plan.files,
		plan.cssImports,
		plan.extraPackages,
		plan.extraPackageVersions,
		plan.hasAiChat,
		plan.seedRouteFiles,
		plan.seedRunnerScript,
		plan.seedPluginCode,
	);
	const cwd = await mkdtemp(
		join(tmpdir(), `btst-playground-${framework}-${plugin}-`),
	);
	try {
		for (const [path, { content }] of Object.entries(files)) {
			const target = join(cwd, path);
			await mkdir(dirname(target), { recursive: true });
			await writeFile(target, content);
		}
		console.log(`Building playground project: ${framework} + ${plugin}`);
		execFileSync("pnpm", ["install", "--no-frozen-lockfile"], {
			cwd,
			stdio: "inherit",
		});
		execFileSync("pnpm", ["run", "build"], { cwd, stdio: "inherit" });
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
