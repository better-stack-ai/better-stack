import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { packCandidate } from "../scripts/pack-candidate.mjs";
import { candidatePackages } from "../scripts/release-gate/packages.mjs";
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

const root = join(import.meta.dirname, "..");
const git = (...args: string[]) =>
	execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const sha = process.argv.includes("--pack") ? git("rev-parse", "HEAD") : null;
const candidates = sha && candidatePackages(sha, git);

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
		// Before publication only exact workspace versions can stand in for npm.
		if (candidates) {
			const manifest = JSON.parse(files["package.json"].content);
			for (const [name, version] of Object.entries(manifest.dependencies)) {
				const source = candidates.get(name);
				if (!source || source.version !== version) continue;
				const packed = await packCandidate({
					packageDir: join(root, dirname(source.path)),
					destination: cwd,
					expectedSha: sha,
				});
				manifest.dependencies[name] = `file:${packed.path}`;
				console.log(`Packed ${name}@${version} from ${sha}`);
			}
			files["package.json"].content = JSON.stringify(manifest);
		}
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
