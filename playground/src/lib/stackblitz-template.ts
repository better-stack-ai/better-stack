import { TESTED_INSTALLATION_SET } from "../../../packages/cli/src/utils/installation-set";
import type { FileWritePlanItem, Framework } from "@btst/codegen/meta";
import type { SeedRouteFile } from "@btst/codegen/meta";

export interface ProjectFile {
	content: string;
}

export type ProjectFiles = Record<string, ProjectFile>;

// Scope the CSS loader to the framework process. WebContainer package installers
// run from a temporary directory and cannot resolve a project-relative NODE_OPTIONS loader.
const nodeWithCssLoader = "node --experimental-loader ./css-noop-loader.mjs";

/**
 * Build the complete StackBlitz project file tree for Next.js.
 *
 * The base skeleton is a minimal Next.js app wired with the memory adapter.
 * The generated files from buildScaffoldPlan are merged on top (overwriting
 * any skeleton file with the same path).
 */
function buildNextjsProjectFiles(
	generatedFiles: FileWritePlanItem[],
	cssImports: string[],
	extraPackages: string[] = [],
	extraPackageVersions: Record<string, string> = {},
	hasAiChat = false,
	seedFiles: SeedRouteFile[] = [],
	seedRunnerScript: string | null = null,
): ProjectFiles {
	const cssImportLines = cssImports.map((c) => `@import "${c}";`).join("\n");
	const baseDependencies: Record<string, string> = {
		"@btst/stack": TESTED_INSTALLATION_SET["@btst/stack"],
		sonner: "2.0.7",
		"@btst/adapter-memory": "3.0.1",
		"better-auth": "1.7.14",
		"@better-auth/core": "1.7.14",
		"@better-auth/utils": "0.5.1",
		"@btst/yar": "1.3.2",
		"@tanstack/react-query": "5.105.0",
		"@tanstack/query-core": "5.105.0",
		next: "16.4.6",
		react: "19.3.1",
		"react-dom": "19.3.1",
		"tw-animate-css": "latest",
		zod: "4.6.7",
		"lucide-react": "0.475.0",
	};
	const pluginDependencies = Object.fromEntries(
		Array.from(new Set(extraPackages)).map((pkgName) => [
			pkgName,
			extraPackageVersions[pkgName] ?? "latest",
		]),
	);
	const dependencies = Object.fromEntries(
		Object.entries({
			...baseDependencies,
			...pluginDependencies,
		}).sort(([left], [right]) => left.localeCompare(right)),
	);

	const files: ProjectFiles = {
		// ── package.json ────────────────────────────────────────────────────────
		"package.json": {
			content: JSON.stringify(
				{
					name: "btst-playground-demo",
					version: "0.0.0",
					private: true,
					scripts: {
						// copy-stack-src.mjs must run before next dev/build so Tailwind's
						// WASM oxide scanner can find selected owner modules outside node_modules.
						// See: https://github.com/tailwindlabs/tailwindcss/issues/18418
						// When seeds are enabled, seed-runner.mjs starts in background and
						// polls the dev server until ready, then calls /api/seed-* routes.
						dev: seedRunnerScript
							? "node copy-stack-src.mjs; node seed-runner.mjs & next dev --webpack"
							: "node copy-stack-src.mjs && next dev --webpack",
						build: "node copy-stack-src.mjs && next build --webpack",
						start: "next start",
					},
					dependencies,
					devDependencies: {
						"@tailwindcss/postcss": "4.3.3",
						"@types/node": "^20",
						"@types/react": "19.3.0",
						"@types/react-dom": "19.3.0",
						postcss: "8.5.32",
						tailwindcss: "4.3.3",
						typescript: "^5",
					},
					stackblitz: {
						installDependencies: false,
						startCommand: "pnpm install && pnpm dev",
					},
				},
				null,
				2,
			),
		},

		// ── copy-stack-src.mjs ───────────────────────────────────────────────────
		// Tailwind's WASM oxide scanner cannot traverse node_modules inside
		// WebContainers (https://github.com/tailwindlabs/tailwindcss/issues/18418).
		// This script copies selected package modules outside node_modules so Tailwind
		// can scan selected owners after the package extraction.
		"copy-stack-src.mjs": {
			content: `#!/usr/bin/env node
import { cp, mkdir, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
const destination = "app/.btst-dist";
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
for (const name of Object.keys(manifest.dependencies || {})) {
  if (name !== "@btst/stack" && name !== "@btst/components" && !name.startsWith("@btst/plugin-")) continue;
  const source = "node_modules/" + name + "/dist";
  if (!existsSync(source)) throw new Error("Missing selected package: " + name);
  await cp(source, destination + "/" + name.slice("@btst/".length), { recursive: true });
}
`,
		},

		// ── .npmrc ──────────────────────────────────────────────────────────────
		// Needed in StackBlitz WebContainers: prevents native module build
		// failures and engine version mismatch errors during npm install.
		".npmrc": {
			content: `legacy-peer-deps=true\nengine-strict=false\n`,
		},

		// ── .env ─────────────────────────────────────────────────────────────────
		".env": {
			content: `# Uncomment and add your OpenAI API key to enable AI chat.\n# OPENAI_API_KEY=sk-...\n`,
		},

		// ── next.config.ts ───────────────────────────────────────────────────────
		// Minimal fallback — the CLI (btst init) generates a richer version when
		// ai-chat or media plugins are selected, which merges on top of this via
		// generatedFiles. Without this fallback, projects without ai-chat/media
		// would have no next.config.ts at all.
		"next.config.ts": {
			content: `import type { NextConfig } from "next"

const nextConfig: NextConfig = {}

export default nextConfig
`,
		},

		// ── tsconfig.json ────────────────────────────────────────────────────────
		"tsconfig.json": {
			content: JSON.stringify(
				{
					compilerOptions: {
						baseUrl: ".",
						target: "ESNext",
						lib: ["dom", "dom.iterable", "esnext"],
						allowJs: true,
						skipLibCheck: true,
						strict: true,
						forceConsistentCasingInFileNames: true,
						noEmit: true,
						esModuleInterop: true,
						module: "esnext",
						moduleResolution: "bundler",
						resolveJsonModule: true,
						isolatedModules: true,
						jsx: "preserve",
						incremental: true,
						paths: { "@/*": ["./*"] },
						plugins: [{ name: "next" }],
					},
					include: [
						"next-env.d.ts",
						"**/*.ts",
						"**/*.tsx",
						".next/types/**/*.ts",
					],
					exclude: ["node_modules"],
				},
				null,
				2,
			),
		},

		// ── postcss.config.mjs ──────────────────────────────────────────────────
		"postcss.config.mjs": {
			content: `export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
`,
		},

		// ── app/globals.css ──────────────────────────────────────────────────────
		"app/globals.css": {
			content: `@import "tailwindcss";
@import "tw-animate-css";
${cssImportLines ? `${cssImportLines}\n` : ""}
/* WebContainers: Tailwind's WASM scanner can't traverse node_modules        */
/* (https://github.com/tailwindlabs/tailwindcss/issues/18418).               */
/* copy-stack-src.mjs copies selected BTST package modules here before dev/build. */
@source "./.btst-dist/**/*.{mjs,cjs}";

${SHARED_THEME_CSS}
`,
		},

		// ── app/layout.tsx ───────────────────────────────────────────────────────
		"app/layout.tsx": {
			content: hasAiChat
				? `import "./globals.css"
import type { ReactNode } from "react"
import { PageAIContextProvider } from "@btst/stack/page-context"

export const metadata = { title: "BTST Playground" }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PageAIContextProvider>{children}</PageAIContextProvider>
      </body>
    </html>
  )
}
`
				: `import "./globals.css"
import type { ReactNode } from "react"

export const metadata = { title: "BTST Playground" }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
`,
		},

		"lib/playground-request.ts": {
			content: `import { headers as nextHeaders } from "next/headers"
import { getServerClientOriginsFromHeaders as trustedOrigins } from "./stack-client.server"

// WebContainers lose Next's request context across await. The isolated demo is anonymous.
export function headers() {
  return process.versions.webcontainer ? new Headers() : nextHeaders()
}

export function getServerClientOriginsFromHeaders(requestHeaders: HeadersInit) {
  // An empty snapshot lets the browser use its own preview origin.
  return process.versions.webcontainer ? {} : trustedOrigins(requestHeaders)
}
`,
		},

		// ── app/page.tsx ─────────────────────────────────────────────────────────
		"app/page.tsx": {
			content: `import Link from "next/link"

export default function Home() {
  return (
    <main style={{ fontFamily: "sans-serif", padding: "2rem", maxWidth: "48rem" }}>
      <h1 style={{ fontSize: "2rem", fontWeight: "bold", marginBottom: "0.5rem" }}>
        BTST Playground
      </h1>
      <p style={{ color: "#666", marginBottom: "1.5rem" }}>
        A demo project generated by the{" "}
        <a href="https://better-stack.ai" style={{ color: "#2563eb" }}>
          BTST Playground
        </a>
        . Navigate to a plugin route below to see it in action.
      </p>
      <nav>
        <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <li>
            <Link href="/pages/route-docs" style={{ color: "#2563eb", textDecoration: "underline" }}>
              /pages/route-docs — Browse all available routes
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  )
}
`,
		},
	};

	// Adapt only scaffold routes that read Next's request context.
	for (const file of generatedFiles) {
		const content = file.content.includes(
			'import { headers } from "next/headers"',
		)
			? file.content
					.replace('from "next/headers"', 'from "@/lib/playground-request"')
					.replace(
						'import { getServerClientOriginsFromHeaders } from "@/lib/stack-client.server"',
						'import { getServerClientOriginsFromHeaders } from "@/lib/playground-request"',
					)
			: file.content;
		files[file.path] = { content };
	}

	// Merge seed route files
	for (const file of seedFiles) {
		files[file.path] = { content: file.content };
	}

	if (seedRunnerScript) {
		files["seed-runner.mjs"] = { content: seedRunnerScript };
	}

	return files;
}

// ── Shared CSS theme tokens ──────────────────────────────────────────────────
// Same token block used by both React Router and TanStack skeletons.
const SHARED_THEME_CSS = `@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar: var(--sidebar);
  --color-chart-5: var(--chart-5);
  --color-chart-4: var(--chart-4);
  --color-chart-3: var(--chart-3);
  --color-chart-2: var(--chart-2);
  --color-chart-1: var(--chart-1);
  --color-ring: var(--ring);
  --color-input: var(--input);
  --color-border: var(--border);
  --color-destructive: var(--destructive);
  --color-accent-foreground: var(--accent-foreground);
  --color-accent: var(--accent);
  --color-muted-foreground: var(--muted-foreground);
  --color-muted: var(--muted);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-secondary: var(--secondary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary: var(--primary);
  --color-popover-foreground: var(--popover-foreground);
  --color-popover: var(--popover);
  --color-card-foreground: var(--card-foreground);
  --color-card: var(--card);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
  --radius-2xl: calc(var(--radius) + 8px);
  --radius-3xl: calc(var(--radius) + 12px);
  --radius-4xl: calc(var(--radius) + 16px);
}

:root {
  --radius: 0.625rem;
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.97 0 0);
  --secondary-foreground: oklch(0.205 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.556 0 0);
  --accent: oklch(0.97 0 0);
  --accent-foreground: oklch(0.205 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --border: oklch(0.922 0 0);
  --input: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --chart-1: oklch(0.646 0.222 41.116);
  --chart-2: oklch(0.6 0.118 184.704);
  --chart-3: oklch(0.398 0.07 227.392);
  --chart-4: oklch(0.828 0.189 84.429);
  --chart-5: oklch(0.769 0.188 70.08);
  --sidebar: oklch(0.985 0 0);
  --sidebar-foreground: oklch(0.145 0 0);
  --sidebar-primary: oklch(0.205 0 0);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.97 0 0);
  --sidebar-accent-foreground: oklch(0.205 0 0);
  --sidebar-border: oklch(0.922 0 0);
  --sidebar-ring: oklch(0.708 0 0);
}

.dark {
  --background: oklch(0.145 0 0);
  --foreground: oklch(0.985 0 0);
  --card: oklch(0.205 0 0);
  --card-foreground: oklch(0.985 0 0);
  --popover: oklch(0.205 0 0);
  --popover-foreground: oklch(0.985 0 0);
  --primary: oklch(0.922 0 0);
  --primary-foreground: oklch(0.205 0 0);
  --secondary: oklch(0.269 0 0);
  --secondary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.269 0 0);
  --muted-foreground: oklch(0.708 0 0);
  --accent: oklch(0.269 0 0);
  --accent-foreground: oklch(0.985 0 0);
  --destructive: oklch(0.704 0.191 22.216);
  --border: oklch(1 0 0 / 10%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.556 0 0);
  --chart-1: oklch(0.488 0.243 264.376);
  --chart-2: oklch(0.696 0.17 162.48);
  --chart-3: oklch(0.769 0.188 70.08);
  --chart-4: oklch(0.627 0.265 303.9);
  --chart-5: oklch(0.645 0.246 16.439);
  --sidebar: oklch(0.205 0 0);
  --sidebar-foreground: oklch(0.985 0 0);
  --sidebar-primary: oklch(0.488 0.243 264.376);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.269 0 0);
  --sidebar-accent-foreground: oklch(0.985 0 0);
  --sidebar-border: oklch(1 0 0 / 10%);
  --sidebar-ring: oklch(0.556 0 0);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
}`;

// ── React Router skeleton ────────────────────────────────────────────────────

function buildReactRouterProjectFiles(
	generatedFiles: FileWritePlanItem[],
	cssImports: string[],
	extraPackages: string[] = [],
	extraPackageVersions: Record<string, string> = {},
	hasAiChat = false,
	seedFiles: SeedRouteFile[] = [],
	seedRunnerScript: string | null = null,
	seedPluginCode: string | null = null,
): ProjectFiles {
	const cssImportLines = cssImports.map((c) => `@import "${c}";`).join("\n");
	const pluginDependencies = Object.fromEntries(
		Array.from(new Set(extraPackages)).map((pkgName) => [
			pkgName,
			extraPackageVersions[pkgName] ?? "latest",
		]),
	);
	const baseDependencies: Record<string, string> = {
		"@btst/adapter-memory": "3.0.1",
		"better-auth": "1.7.14",
		"@better-auth/core": "1.7.14",
		"@better-auth/utils": "0.5.1",
		"@btst/stack": TESTED_INSTALLATION_SET["@btst/stack"],
		sonner: "2.0.7",
		"@btst/yar": "1.3.2",
		"@react-router/node": "8.5.1",
		"@react-router/serve": "8.5.1",
		"@tanstack/react-query": "5.105.0",
		"@tanstack/query-core": "5.105.0",
		react: "19.3.1",
		"react-dom": "19.3.1",
		"react-router": "8.5.1",
		"tw-animate-css": "latest",
		zod: "4.6.7",
		"lucide-react": "0.475.0",
	};
	const dependencies = Object.fromEntries(
		Object.entries({ ...baseDependencies, ...pluginDependencies }).sort(
			([l], [r]) => l.localeCompare(r),
		),
	);

	const files: ProjectFiles = {
		"package.json": {
			content: JSON.stringify(
				{
					name: "btst-playground-demo",
					version: "0.0.0",
					private: true,
					type: "module",
					scripts: {
						dev: seedRunnerScript
							? `node copy-stack-src.mjs; node seed-runner.mjs & ${nodeWithCssLoader} node_modules/@react-router/dev/bin.cjs dev`
							: `node copy-stack-src.mjs && ${nodeWithCssLoader} node_modules/@react-router/dev/bin.cjs dev`,
						build: `node copy-stack-src.mjs && ${nodeWithCssLoader} node_modules/@react-router/dev/bin.cjs build`,
						start: "react-router-serve ./build/server/index.js",
					},
					dependencies,
					devDependencies: {
						"@react-router/dev": "8.5.1",
						"@tailwindcss/vite": "4.3.3",
						"@types/node": "^22",
						"@types/react": "19.3.0",
						"@types/react-dom": "19.3.0",
						tailwindcss: "4.3.3",
						typescript: "^5",
						vite: "8.3.5",
						"vite-tsconfig-paths": "^6.1.1",
					},
					stackblitz: {
						installDependencies: false,
						startCommand: "pnpm install && pnpm dev",
					},
				},
				null,
				2,
			),
		},

		"copy-stack-src.mjs": {
			content: `#!/usr/bin/env node
import { cp, mkdir, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
const destination = "app/.btst-dist";
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
for (const name of Object.keys(manifest.dependencies || {})) {
  if (name !== "@btst/stack" && name !== "@btst/components" && !name.startsWith("@btst/plugin-")) continue;
  const source = "node_modules/" + name + "/dist";
  if (!existsSync(source)) throw new Error("Missing selected package: " + name);
  await cp(source, destination + "/" + name.slice("@btst/".length), { recursive: true });
}
`,
		},

		".npmrc": {
			content: `legacy-peer-deps=true\nengine-strict=false\n`,
		},

		// ── .env ─────────────────────────────────────────────────────────────────
		".env": {
			content: `# Uncomment and add your OpenAI API key to enable AI chat.\n# OPENAI_API_KEY=sk-...\n`,
		},

		// ── css-noop-loader.mjs ──────────────────────────────────────────────────
		// WebContainers runs a WASI-based Node.js that cannot register Vite's
		// internal ESM hooks, so CSS imports from SSR-evaluated node_modules (e.g.
		// highlight.js) reach Node's native loader and fail. This custom loader
		// intercepts .css imports from node_modules only — project-local CSS files
		// (app.css, globals.css) are left alone so Vite can deliver them to the browser.
		// The generated dev and build scripts load it in the framework process.
		"css-noop-loader.mjs": {
			content: `export async function load(url, context, nextLoad) {
  if (/\\.css(\\?.*)?$/.test(url) && url.includes('/node_modules/')) {
    return { format: 'module', shortCircuit: true, source: '' }
  }
  return nextLoad(url, context)
}
`,
		},

		"vite.config.ts": {
			content: `import { reactRouter } from "@react-router/dev/vite"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"
import tsconfigPaths from "vite-tsconfig-paths"
${seedPluginCode ? `\nconst btstSeedPlugin = ${seedPluginCode}\n` : ""}
export default defineConfig({
  plugins: [
    tailwindcss(),
    reactRouter(),
    tsconfigPaths(),
    {
      // WebContainers: Node's ESM loader cannot handle .css imports inside SSR
      // bundles (ERR_UNKNOWN_FILE_EXTENSION). Return an empty module for every
      // .css file during SSR so the import is a no-op rather than a crash.
      name: "ssr-ignore-css",
      enforce: "pre",
      load(id, options) {
        if (options?.ssr && /\\.css(\\?.*)?$/.test(id)) {
          return { code: "" }
        }
      },
    },${seedPluginCode ? "\n    btstSeedPlugin," : ""}
  ],
  ssr: {
    // Bundle @btst/* and highlight.js through Vite so the plugin above can
    // intercept their .css imports before they reach Node's ESM loader.
    noExternal: ["@btst", "highlight.js", "lucide-react"],
  },
  define: {
    "import.meta.env.VITE_BASE_URL": JSON.stringify("http://localhost:5173"),
    // Expose the base URL to SSR code (process.env.BASE_URL is checked by
    // the generated stack-client.tsx getBaseURL() on the server side).
    "process.env.BASE_URL": JSON.stringify("http://localhost:5173"),
    // No OPENAI_API_KEY in WebContainers — banner will prompt users to add it.
    "import.meta.env.VITE_HAS_OPENAI_KEY": JSON.stringify(""),
  },
})
`,
		},

		"react-router.config.ts": {
			content: `import type { Config } from "@react-router/dev/config"

export default {
  ssr: true,
} satisfies Config
`,
		},

		"tsconfig.json": {
			content: JSON.stringify(
				{
					include: [
						"**/*",
						"**/.server/**/*",
						"**/.client/**/*",
						".react-router/types/**/*",
					],
					compilerOptions: {
						lib: ["DOM", "DOM.Iterable", "ES2022"],
						types: ["node", "vite/client"],
						target: "ES2022",
						module: "ES2022",
						moduleResolution: "bundler",
						jsx: "react-jsx",
						rootDirs: [".", "./.react-router/types"],
						baseUrl: ".",
						paths: { "~/*": ["./app/*"] },
						esModuleInterop: true,
						verbatimModuleSyntax: true,
						noEmit: true,
						resolveJsonModule: true,
						skipLibCheck: true,
						strict: true,
					},
				},
				null,
				2,
			),
		},

		"app/app.css": {
			content: `@import "tailwindcss";
@import "tw-animate-css";
${cssImportLines ? `${cssImportLines}\n` : ""}
/* WebContainers: Tailwind's WASM scanner can't traverse node_modules        */
/* copy-stack-src.mjs copies selected BTST package modules here before dev/build. */
@source "./.btst-dist/**/*.{mjs,cjs}";

${SHARED_THEME_CSS}
`,
		},

		"app/root.tsx": {
			content: `import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router"
import "./app.css"
${hasAiChat ? `import { PageAIContextProvider } from "@btst/stack/page-context"\n` : ""}
export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        ${
					hasAiChat
						? `<PageAIContextProvider>
          {children}
        </PageAIContextProvider>`
						: `{children}`
				}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App() {
  return <Outlet />
}

export function ErrorBoundary({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error)
  return (
    <main style={{ padding: "2rem" }}>
      <h1>Error</h1>
      <pre>{message}</pre>
    </main>
  )
}
`,
		},

		"app/routes.ts": {
			content: (() => {
				const generatedPaths = new Set(generatedFiles.map((f) => f.path));
				const seedRouteEntries = seedFiles
					.map((f) => {
						// React Router seed files use flat dot notation:
						// "app/routes/api.seed-blog.ts" → route file "routes/api.seed-blog.ts"
						const routeFile = f.path.replace(/^app\//, "");
						const m = routeFile.match(/routes\/api\.seed-(.+)\.ts$/);
						if (!m) return null;
						const pluginKey = m[1];
						return `  route("api/seed-${pluginKey}", "${routeFile}"),`;
					})
					.filter(Boolean)
					.join("\n");
				const pluginRouteEntries = [
					generatedPaths.has("app/routes/form-demo.tsx") &&
						`  route("form-demo/:slug", "routes/form-demo.tsx"),`,
					generatedPaths.has("app/routes/preview.tsx") &&
						`  route("preview/:slug", "routes/preview.tsx"),`,
					generatedPaths.has("app/routes/public-chat.tsx") &&
						`  route("public-chat", "routes/public-chat.tsx"),`,
					generatedPaths.has("app/routes/sitemap.xml.ts") &&
						`  route("sitemap.xml", "routes/sitemap.xml.ts"),`,
				]
					.filter(Boolean)
					.join("\n");
				return `import { type RouteConfig, index, layout, route } from "@react-router/dev/routes"

export default [
  index("routes/home.tsx"),
  layout("routes/pages/_layout.tsx", [
    route("pages/*", "routes/pages/$.tsx"),
  ]),${pluginRouteEntries ? `\n${pluginRouteEntries}` : ""}
  route("api/data/*", "routes/api/data/$.ts"),${seedRouteEntries ? `\n${seedRouteEntries}` : ""}
] satisfies RouteConfig
`;
			})(),
		},

		"app/routes/home.tsx": {
			content: `import { Link } from "react-router"

export default function Home() {
  return (
    <main style={{ fontFamily: "sans-serif", padding: "2rem", maxWidth: "48rem" }}>
      <h1 style={{ fontSize: "2rem", fontWeight: "bold", marginBottom: "0.5rem" }}>
        BTST Playground
      </h1>
      <p style={{ color: "#666", marginBottom: "1.5rem" }}>
        A demo project generated by the BTST Playground. Navigate to a plugin route below.
      </p>
      <nav>
        <Link
          to="/pages/route-docs"
          style={{ color: "#2563eb", textDecoration: "underline" }}
        >
          /pages/route-docs — Browse all available routes
        </Link>
      </nav>
    </main>
  )
}
`,
		},
	};

	for (const file of generatedFiles) {
		files[file.path] = { content: file.content };
	}

	for (const file of seedFiles) {
		files[file.path] = { content: file.content };
	}

	if (seedRunnerScript) {
		files["seed-runner.mjs"] = { content: seedRunnerScript };
	}

	return files;
}

// ── TanStack Start skeleton ──────────────────────────────────────────────────

function buildTanstackProjectFiles(
	generatedFiles: FileWritePlanItem[],
	cssImports: string[],
	extraPackages: string[] = [],
	extraPackageVersions: Record<string, string> = {},
	hasAiChat = false,
	seedFiles: SeedRouteFile[] = [],
	seedRunnerScript: string | null = null,
	seedPluginCode: string | null = null,
): ProjectFiles {
	const cssImportLines = cssImports.map((c) => `@import "${c}";`).join("\n");
	const pluginDependencies = Object.fromEntries(
		Array.from(new Set(extraPackages)).map((pkgName) => [
			pkgName,
			extraPackageVersions[pkgName] ?? "latest",
		]),
	);
	const baseDependencies: Record<string, string> = {
		"@btst/adapter-memory": "3.0.1",
		"better-auth": "1.7.14",
		"@better-auth/core": "1.7.14",
		"@better-auth/utils": "0.5.1",
		"@btst/stack": TESTED_INSTALLATION_SET["@btst/stack"],
		sonner: "2.0.7",
		"@btst/yar": "1.3.2",
		"@tanstack/react-query": "5.105.0",
		"@tanstack/query-core": "5.105.0",
		"@tanstack/react-router": "1.170.46",
		"@tanstack/react-router-ssr-query": "1.167.3",
		"@tanstack/react-start": "1.169.4",
		react: "19.3.1",
		"react-dom": "19.3.1",
		tailwindcss: "4.3.3",
		"tw-animate-css": "latest",
		zod: "4.6.7",
		srvx: "1.0.8",
		"lucide-react": "0.475.0",
	};
	const dependencies = Object.fromEntries(
		Object.entries({ ...baseDependencies, ...pluginDependencies }).sort(
			([l], [r]) => l.localeCompare(r),
		),
	);

	const files: ProjectFiles = {
		"package.json": {
			content: JSON.stringify(
				{
					name: "btst-playground-demo",
					version: "0.0.0",
					private: true,
					type: "module",
					scripts: {
						dev: seedRunnerScript
							? `node copy-stack-src.mjs; node seed-runner.mjs & ${nodeWithCssLoader} node_modules/vite/bin/vite.js dev`
							: `node copy-stack-src.mjs && ${nodeWithCssLoader} node_modules/vite/bin/vite.js dev`,
						build: `node copy-stack-src.mjs && ${nodeWithCssLoader} node_modules/vite/bin/vite.js build`,
						start: `${nodeWithCssLoader} server.mjs`,
					},
					dependencies,
					devDependencies: {
						"@tailwindcss/vite": "4.3.3",
						"@tanstack/router-cli": "1.167.46",
						"@types/node": "^22",
						"@types/react": "19.3.0",
						"@types/react-dom": "19.3.0",
						"@vitejs/plugin-react": "^6.1.2",
						typescript: "^5",
						vite: "8.3.5",
						"vite-tsconfig-paths": "^6.1.1",
					},
					stackblitz: {
						installDependencies: false,
						startCommand: "pnpm install && pnpm dev",
					},
				},
				null,
				2,
			),
		},

		"copy-stack-src.mjs": {
			content: `#!/usr/bin/env node
import { cp, mkdir, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
const destination = "src/.btst-dist";
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
for (const name of Object.keys(manifest.dependencies || {})) {
  if (name !== "@btst/stack" && name !== "@btst/components" && !name.startsWith("@btst/plugin-")) continue;
  const source = "node_modules/" + name + "/dist";
  if (!existsSync(source)) throw new Error("Missing selected package: " + name);
  await cp(source, destination + "/" + name.slice("@btst/".length), { recursive: true });
}
`,
		},

		".npmrc": {
			content: `legacy-peer-deps=true\nengine-strict=false\n`,
		},

		// ── .env ─────────────────────────────────────────────────────────────────
		".env": {
			content: `# Uncomment and add your OpenAI API key to enable AI chat.\n# OPENAI_API_KEY=sk-...\n`,
		},

		"css-noop-loader.mjs": {
			content: `export async function load(url, context, nextLoad) {
  if (/\\.css(\\?.*)?$/.test(url) && url.includes('/node_modules/')) {
    return { format: 'module', shortCircuit: true, source: '' }
  }
  return nextLoad(url, context)
}
`,
		},

		"vite.config.ts": {
			content: `import { defineConfig } from "vite"
import { fileURLToPath } from "node:url"
import tsConfigPaths from "vite-tsconfig-paths"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
${seedPluginCode ? `\nconst btstSeedPlugin = ${seedPluginCode}\n` : ""}
// WebContainers lose TanStack's request context across native async/await.
const webcontainer = Boolean(process.versions.webcontainer)

export default defineConfig({
  resolve: {
    alias: webcontainer ? {
      "@/lib/stack-client.origins": fileURLToPath(new URL("./src/lib/webcontainer-origins.ts", import.meta.url)),
    } : {},
  },
  server: { port: 3000 },
  plugins: [
    tsConfigPaths(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),${seedPluginCode ? "\n    btstSeedPlugin," : ""}
  ],
  ssr: {
    noExternal: ["@btst", "highlight.js", "lucide-react"],
  },
  define: {
    "import.meta.env.VITE_BTST_WEBCONTAINER": JSON.stringify(webcontainer),
    "import.meta.env.VITE_BASE_URL": JSON.stringify("http://localhost:3000"),
    // No OPENAI_API_KEY in WebContainers — banner will prompt users to add it.
    "import.meta.env.VITE_HAS_OPENAI_KEY": JSON.stringify(""),
  },
})
`,
		},

		"tsconfig.json": {
			content: JSON.stringify(
				{
					compilerOptions: {
						jsx: "react-jsx",
						moduleResolution: "Bundler",
						module: "ESNext",
						target: "ES2022",
						skipLibCheck: true,
						strictNullChecks: true,
						baseUrl: ".",
						paths: { "@/*": ["./src/*"] },
					},
				},
				null,
				2,
			),
		},

		"src/styles/globals.css": {
			content: `@import "tailwindcss";
@import "tw-animate-css";
${cssImportLines ? `${cssImportLines}\n` : ""}
/* WebContainers: Tailwind's WASM scanner can't traverse node_modules        */
/* copy-stack-src.mjs copies selected BTST package modules here before dev/build. */
@source "../.btst-dist/**/*.{mjs,cjs}";

${SHARED_THEME_CSS}
`,
		},

		"server.mjs": {
			content: `import { serve } from "srvx/node"
import { staticMiddleware } from "srvx/static"
import { posix } from "node:path"
import handler from "./dist/server/server.js"

const uploads = staticMiddleware({ dir: "public" })

serve({
  middleware: [
    (request, next) => {
      let pathname
      try {
        pathname = posix.normalize(
          decodeURI(new URL(request.url).pathname).replaceAll("\\\\", "/"),
        )
      } catch {
        return new Response("Bad request", { status: 400 })
      }
      return pathname.startsWith("/uploads/")
        ? uploads(request, () => new Response("Not found", { status: 404 }))
        : next()
    },
    staticMiddleware({ dir: "dist/client" }),
  ],
  fetch: (request) => handler.fetch(request),
})
`,
		},

		"src/lib/webcontainer-origins.ts": {
			content: `// The browser preview and its in-memory API share one origin.
export function getTrustedClientOrigins() {
  return { apiOrigin: window.location.origin, siteOrigin: window.location.origin }
}
`,
		},

		"src/router.tsx": {
			content: `import { createRouter } from "@tanstack/react-router"
import { routeTree } from "./routeTree.gen"
import { QueryClient, isServer } from "@tanstack/react-query"
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query"

export interface MyRouterContext {
  queryClient: QueryClient
}

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: isServer ? 60 * 1000 : 0,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: false,
      },
      dehydrate: {
        shouldDehydrateQuery: () => true,
      },
    },
  })

  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: false,
    defaultPendingComponent: () => <p role="status">Loading…</p>,
    context: { queryClient },
    notFoundMode: "root",
  })

  setupRouterSsrQueryIntegration({ router, queryClient })

  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
`,
		},

		"src/routes/__root.tsx": {
			content: `import { createRootRouteWithContext, HeadContent, Scripts } from "@tanstack/react-router"
import globalsCss from "@/styles/globals.css?url"
import type { MyRouterContext } from "@/router"
${hasAiChat ? `import { PageAIContextProvider } from "@btst/stack/page-context"\n` : ""}
export const Route = createRootRouteWithContext<MyRouterContext>()({
  head: () => ({
    meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }],
    links: [{ rel: "stylesheet", href: globalsCss }],
  }),
  ssr: !import.meta.env.VITE_BTST_WEBCONTAINER,
  shellComponent: RootShell,
})

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        ${
					hasAiChat
						? `<PageAIContextProvider>
          {children}
        </PageAIContextProvider>`
						: `{children}`
				}
        <Scripts />
      </body>
    </html>
  )
}
`,
		},

		"src/routes/index.tsx": {
			content: `import { createFileRoute, Link } from "@tanstack/react-router"

export const Route = createFileRoute("/")({
  component: Home,
})

function Home() {
  return (
    <main style={{ fontFamily: "sans-serif", padding: "2rem", maxWidth: "48rem" }}>
      <h1 style={{ fontSize: "2rem", fontWeight: "bold", marginBottom: "0.5rem" }}>
        BTST Playground
      </h1>
      <p style={{ color: "#666", marginBottom: "1.5rem" }}>
        A demo project generated by the BTST Playground. Navigate to a plugin route below.
      </p>
      <nav>
        <Link
          to="/pages/$"
          params={{ _splat: "route-docs" }}
          style={{ color: "#2563eb", textDecoration: "underline" }}
        >
          /pages/route-docs — Browse all available routes
        </Link>
      </nav>
    </main>
  )
}
`,
		},
	};

	for (const file of generatedFiles) {
		files[file.path] = { content: file.content };
	}

	for (const file of seedFiles) {
		files[file.path] = { content: file.content };
	}

	if (seedRunnerScript) {
		files["seed-runner.mjs"] = { content: seedRunnerScript };
	}

	return files;
}

// ── Public dispatcher ────────────────────────────────────────────────────────

/**
 * Build the complete StackBlitz project file tree for the given framework.
 *
 * The base skeleton provides framework boilerplate (package.json, config,
 * CSS, root layout). Generated files from buildScaffoldPlan are merged on
 * top, overwriting any skeleton file with the same path.
 */
export function buildProjectFiles(
	framework: Framework,
	generatedFiles: FileWritePlanItem[],
	cssImports: string[],
	extraPackages: string[] = [],
	extraPackageVersions: Record<string, string> = {},
	hasAiChat = false,
	seedFiles: SeedRouteFile[] = [],
	seedRunnerScript: string | null = null,
	seedPluginCode: string | null = null,
): ProjectFiles {
	if (framework === "react-router") {
		return buildReactRouterProjectFiles(
			generatedFiles,
			cssImports,
			extraPackages,
			extraPackageVersions,
			hasAiChat,
			seedFiles,
			seedRunnerScript,
			seedPluginCode,
		);
	}
	if (framework === "tanstack") {
		return buildTanstackProjectFiles(
			generatedFiles,
			cssImports,
			extraPackages,
			extraPackageVersions,
			hasAiChat,
			seedFiles,
			seedRunnerScript,
			seedPluginCode,
		);
	}
	return buildNextjsProjectFiles(
		generatedFiles,
		cssImports,
		extraPackages,
		extraPackageVersions,
		hasAiChat,
		seedFiles,
		seedRunnerScript,
	);
}

/**
 * Convert project files to the format expected by @stackblitz/sdk embedProject()
 */
export function toSdkFiles(projectFiles: ProjectFiles): Record<string, string> {
	return Object.fromEntries(
		Object.entries(projectFiles).map(([path, { content }]) => [path, content]),
	);
}
