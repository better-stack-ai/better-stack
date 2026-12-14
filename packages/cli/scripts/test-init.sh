#!/usr/bin/env bash
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; BLUE='\033[0;34m'; YELLOW='\033[1;33m'; NC='\033[0m'
step()    { echo -e "\n${BLUE}== $1 ==${NC}"; }
success() { echo -e "${GREEN}✓ $1${NC}"; }
warn()    { echo -e "${YELLOW}⚠ $1${NC}"; }
error()   { echo -e "${RED}✗ $1${NC}"; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PACKAGE_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(cd "$PACKAGE_DIR/../.." && pwd)"
TEST_DIR=$(mktemp -d "${TMPDIR:-/tmp}/test-btst-init-XXXXXX")
TEST_PASSED=false
SHADCN_VERSION="4.23.0"
export MEMORY_PLUGIN_LIST="blog,ai-chat,cms,ui-builder,job-board,kanban,ecommerce,feature-flags,calendar,comments,media,route-docs,open-api,tables,better-auth-ui"

cleanup() {
	if [ "$TEST_PASSED" = true ]; then
		rm -rf "$TEST_DIR"
	else
		warn "Fixture preserved for debugging: $TEST_DIR"
	fi
}
trap cleanup EXIT

write_project_hash() {
	local output_file="$1"
	node <<'EOF' > "$output_file"
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = process.cwd();
const ignored = new Set(["node_modules", ".next", ".git"]);
const records = [];

function walk(dir) {
	for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
		if (ignored.has(name.name)) continue;
		const absolutePath = path.join(dir, name.name);
		const relativePath = path.relative(root, absolutePath);
		if (name.isDirectory()) {
			walk(absolutePath);
			continue;
		}
		if (!name.isFile()) continue;
		records.push({
			path: relativePath,
			content: fs.readFileSync(absolutePath),
		});
	}
}

walk(root);
records.sort((a, b) => a.path.localeCompare(b.path));

const hash = crypto.createHash("sha256");
for (const record of records) {
	hash.update(record.path);
	hash.update("\0");
	hash.update(record.content);
	hash.update("\0");
}
process.stdout.write(hash.digest("hex"));
EOF
}

step "Building and packing selected local candidates"
cd "$ROOT_DIR"
pnpm --filter @btst/codegen build
export BTST_INIT_ARTIFACTS="$TEST_DIR/artifacts.json"
export BTST_INIT_ARTIFACTS_DIR="$TEST_DIR/artifacts"
node --input-type=module <<'PACK_CANDIDATES'
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { packCandidate } from "./scripts/pack-candidate.mjs";

const require = createRequire(import.meta.url);
const { PLUGINS } = require("./packages/cli/dist/lib.cjs");
const selected = new Set(process.env.MEMORY_PLUGIN_LIST.split(","));
const names = new Set(["@btst/stack", "@btst/codegen"]);
for (const plugin of PLUGINS.filter(plugin => selected.has(plugin.key))) {
  if (plugin.packageName) names.add(plugin.packageName);
  for (const spec of plugin.extraInstallSpecs || []) {
    if (spec.startsWith("@btst/plugin-")) names.add(spec.slice(0, spec.lastIndexOf("@")));
  }
}
const directory = name => join(process.cwd(), "packages",
  name === "@btst/codegen" ? "cli" : name.slice("@btst/".length));
for (const name of names) {
  const manifest = JSON.parse(await readFile(join(directory(name), "package.json"), "utf8"));
  for (const dependency of Object.keys(manifest.dependencies || {})) {
    if (dependency.startsWith("@btst/plugin-")) names.add(dependency);
  }
}
execFileSync("pnpm", ["exec", "turbo", "build", ...[...names].map(name => "--filter=" + name)], {
  stdio: ["ignore", 2, 2],
});
const artifacts = {};
for (const name of names) {
  artifacts[name] = await packCandidate({
    packageDir: directory(name),
    destination: process.env.BTST_INIT_ARTIFACTS_DIR,
  });
}
await writeFile(process.env.BTST_INIT_ARTIFACTS, JSON.stringify(artifacts));
PACK_CANDIDATES
mapfile -t CANDIDATE_TARBALLS < <(node -e 'const fs=require("fs");const artifacts=JSON.parse(fs.readFileSync(process.env.BTST_INIT_ARTIFACTS,"utf8"));console.log(Object.values(artifacts).map(item=>item.path).join("\n"));')
success "Packed selected candidates and required package code"


step "Creating Next.js fixture"
mkdir -p "$TEST_DIR"
cd "$TEST_DIR"
npx --yes create-next-app@latest app \
	--typescript \
	--tailwind \
	--eslint \
	--app \
	--use-npm \
	--yes
cd "$TEST_DIR/app"
# The Next lint plugins declare support through ESLint 9. Keep strict peer checks enabled.
npm pkg set devDependencies.eslint=9.39.5
echo "legacy-peer-deps=true" > .npmrc
step "Initializing shadcn Next.js baseline"
npx --yes "shadcn@${SHADCN_VERSION}" init --defaults --force --base radix > "$TEST_DIR/shadcn-init.log" 2>&1
if ! node -e 'const fs=require("fs");const s=fs.readFileSync("app/globals.css","utf8");const hasColorInput=s.includes("--color-input: var(--input);");const hasInputToken=s.includes("--input:");process.exit(hasColorInput&&hasInputToken?0:1)'; then
	error "Shadcn baseline is missing required Tailwind tokens (--color-input / --input)"
	error "See shadcn init log: $TEST_DIR/shadcn-init.log"
	exit 1
fi
success "Initialized shadcn baseline in fixture (radix, v${SHADCN_VERSION})"

# shadcn init generates mode-toggle.tsx (needs dropdown-menu) and sonner.tsx.
# next build type-checks all .tsx files, so missing components cause build failures.
npx --yes "shadcn@${SHADCN_VERSION}" add dropdown-menu --yes > /dev/null 2>&1
success "Added shadcn dropdown-menu (required by generated mode-toggle.tsx)"
success "Fixture created at $TEST_DIR/app"

step "Installing packed tarballs"
npm install "${CANDIDATE_TARBALLS[@]}" --legacy-peer-deps
success "Installed local @btst/stack and @btst/codegen"

step "Rejecting Form Builder with the non-isolating memory scaffold"
write_project_hash "$TEST_DIR/init-memory-before.hash"
if npx @btst/codegen init --yes --framework nextjs --adapter memory --plugins form-builder --skip-install > "$TEST_DIR/init-memory-form-builder.log" 2>&1; then
	error "Expected memory + Form Builder init to fail"
	exit 1
fi
write_project_hash "$TEST_DIR/init-memory-after.hash"
if ! grep -q "requires an adapter with isolated transaction support" "$TEST_DIR/init-memory-form-builder.log"; then
	error "Expected Form Builder transaction guidance was not printed"
	exit 1
fi
if [ "$(cat "$TEST_DIR/init-memory-before.hash")" != "$(cat "$TEST_DIR/init-memory-after.hash")" ]; then
	error "Rejected memory + Form Builder init modified the fixture"
	exit 1
fi
success "Memory + Form Builder failed before scaffolding"

step "Running compatible memory btst init (first pass)"
npx @btst/codegen init --yes --framework nextjs --adapter memory --plugins "$MEMORY_PLUGIN_LIST" --skip-install 2>&1 | tee "$TEST_DIR/init-first.log"
if ! node -e 'const fs=require("fs");const s=fs.readFileSync(process.argv[1],"utf8");process.exit(s.includes("Running @btst/codegen init")?0:1)' "$TEST_DIR/init-first.log"; then
	error "Expected runtime banner not found in init output"
	exit 1
fi
grep -Fq 'Tables denies requests by default.' "$TEST_DIR/init-first.log"
grep -Fq 'tables: tablesBackendPlugin({ access: () => false })' lib/stack.ts
success "First init run completed"

step "Installing runtime deps needed for generated files"
STACK_PEERS=$(node -e '
const p=require("./node_modules/@btst/stack/package.json");
const versions={"@btst/yar":"1.3.2","@tanstack/react-query":"5.105.0","better-call":"1.4.6",react:"19.3.1","react-dom":"19.3.1","react-error-boundary":"4.1.2",sonner:"2.0.7",zod:"4.6.7"};
process.stdout.write(Object.keys(p.peerDependencies||{}).filter(name=>!p.peerDependenciesMeta?.[name]?.optional).map(name=>name+"@"+versions[name]).join(" "));
')
# Collect extraPackages from the maintained plugin catalog via @btst/codegen.
PLUGIN_EXTRA_PACKAGES=$(node -e '
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PLUGINS, ADAPTERS } = require("./node_modules/@btst/codegen/dist/lib.cjs");
// Check the public install contract before substituting the unpublished companion.
assert.equal(ADAPTERS.find(adapter => adapter.key === "memory").installSpec, "@btst/adapter-memory@3.0.2-beta.0");
assert.deepEqual(PLUGINS.find(plugin => plugin.key === "better-auth-ui").extraInstallSpecs, [
  "@btst/better-auth-ui@3.0.4-beta.2", "@tanstack/query-core@5.105.0", "better-auth@1.7.30",
  "@better-auth/core@1.7.30", "@better-auth/utils@0.5.2", "@better-fetch/fetch@1.3.3",
  "better-call@1.4.6", "@better-auth/api-key@1.7.30", "@better-auth/passkey@1.7.30",
]);
assert.equal(require("./node_modules/@btst/stack/package.json").dependencies["@btst/db"], "3.0.2-beta.0");
const selected = new Set(process.env.MEMORY_PLUGIN_LIST.split(","));
const artifacts = JSON.parse(fs.readFileSync(process.env.BTST_INIT_ARTIFACTS, "utf8"));
const extras = PLUGINS.filter(p => selected.has(p.key)).flatMap(p => p.extraInstallSpecs || p.extraPackages || []).map(spec =>
  spec.startsWith("@btst/better-auth-ui@") && process.env.BTST_AUTH_UI_TARBALL
    ? process.env.BTST_AUTH_UI_TARBALL
    : artifacts[spec.slice(0, spec.lastIndexOf("@"))]?.path || spec
);
process.stdout.write([...new Set(extras)].join(" "));
')
# Install adapter, maintained plugin extras, and @btst/stack peers.
# This fixture uses --skip-install with packed artifacts, so install the generated theme prerequisite here.
# Re-enable strict peer resolution here so this fixture catches incompatible cohorts.
rm .npmrc
npx --yes npm@12.2.1 install --strict-peer-deps --save-exact @btst/adapter-memory@3.0.2-beta.0 next-themes@0.4.6 lucide-react@0.475.0 $PLUGIN_EXTRA_PACKAGES $STACK_PEERS
success "Installed aligned runtime deps with strict peer resolution"

BTST_CLI_VERSION=$(npx --yes @btst/cli@3.0.2-beta.0 --version)
test "$BTST_CLI_VERSION" = "3.0.2-beta.0"
test ! -e node_modules/@btst/cli
success "Ran @btst/cli@3.0.2-beta.0 without adding it to the consumer graph"

step "Asserting generated files and patches"
test -f "lib/stack.ts"
test -f "lib/stack-client.tsx"
test -f "lib/auth-client.ts"
test -f "lib/stack-client.server.ts"
test -f "lib/query-client.ts"
test -f "app/api/data/[[...all]]/route.ts"
test -f "app/(request)/pages/[[...all]]/page.tsx"
test -f "app/(request)/pages/layout.tsx"
test -f "app/(static)/pages/layout.tsx"
test -f "app/pages/client-layout.tsx"
node -e 'const fs=require("fs");const s=fs.readFileSync("lib/stack.ts","utf8");process.exit(s.includes("import { createBackendStack } from \"@btst/stack/api\"")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("lib/stack.ts","utf8");process.exit(s.includes("mediaBackendPlugin({ storageAdapter: localAdapter() })")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("lib/stack-client.tsx","utf8");process.exit(s.includes("createClientStack")&&s.includes("NEXT_PUBLIC_BASE_URL")&&!s.includes("getStackClientForRequest")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("lib/stack-client.tsx","utf8");process.exit(s.includes("auth: authClientPlugin()")&&s.includes("account: accountClientPlugin()")&&!s.includes("organizationClientPlugin")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("lib/auth-client.ts","utf8");process.exit(s.includes("createAuthClient")&&s.includes("/api/auth")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("lib/stack-client.server.ts","utf8");process.exit(s.includes("getStackClientForRequest")&&s.includes("resolveTrustedClientOrigins")&&s.includes("filterCredentialForwardingHeaders")&&s.includes("NEXT_PUBLIC_BASE_URL")?0:1)'
node -e 'const fs=require("fs");const request=fs.readFileSync("app/(request)/pages/layout.tsx","utf8"),staticLayout=fs.readFileSync("app/(static)/pages/layout.tsx","utf8"),client=fs.readFileSync("app/pages/client-layout.tsx","utf8");process.exit(request.includes("getServerClientOriginsFromHeaders(await headers())")&&staticLayout.includes("getServerClientOrigins()")&&!staticLayout.includes("next/headers")&&client.includes("getStackClient(queryClient, clientOrigins)")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("app/globals.css","utf8");process.exit(s.includes("@btst/plugin-ui-builder/css")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("app/pages/client-layout.tsx","utf8");process.exit(s.includes("authClient")&&s.includes("frameworkRouter.refresh()")&&!s.includes("account: true")&&s.includes("/pages/account/account")&&!s.includes("organization:")?0:1)'
node -e 'const fs=require("fs");const s=fs.readFileSync("app/globals.css","utf8");process.exit(s.includes("@btst/better-auth-ui/css")?0:1)'
success "Generation + patch checks passed"

step "Adding third-party public extension fixture"
mkdir -p lib/fixtures
cp "$PACKAGE_DIR/scripts/fixtures/third-party-plugin.tsx" lib/fixtures/third-party-plugin.tsx
success "Third-party fixture uses public plugin definitions and inferred overrides"

step "Migrating the previous Next.js scaffold on rerun"
rm -r "app/(request)/pages" "app/(static)/pages"
rm "app/pages/client-layout.tsx"
cp -R "$PACKAGE_DIR/scripts/fixtures/legacy-next/e9ff9448/app/pages/." "app/pages/"

npx @btst/codegen init --yes --framework nextjs --adapter memory --plugins "$MEMORY_PLUGIN_LIST" --skip-install > "$TEST_DIR/init-migration.log" 2>&1

test ! -e "app/pages/[[...all]]/page.tsx"
test ! -e "app/pages/layout.tsx"
test ! -e "app/pages/ssg-blog/page.tsx"
test ! -e "app/pages/ssg-blog/[slug]/page.tsx"
test ! -e "app/pages/ssg-cms/[typeSlug]/page.tsx"
test ! -e "app/pages/ssg-forms/page.tsx"
test ! -e "app/pages/ssg-kanban/page.tsx"
test -f "app/(request)/pages/[[...all]]/page.tsx"
test -f "app/(request)/pages/layout.tsx"
test -f "app/(static)/pages/layout.tsx"
test -f "app/(static)/pages/ssg-blog/page.tsx"
test -f "app/(static)/pages/ssg-blog/[slug]/page.tsx"
test -f "app/(static)/pages/ssg-cms/[typeSlug]/page.tsx"
test -f "app/(static)/pages/ssg-kanban/page.tsx"
grep -q "Legacy Next.js files removed: 7" "$TEST_DIR/init-migration.log"
success "Previous scaffold migrated without duplicate /pages routes"

step "Idempotency check after migration"
write_project_hash "$TEST_DIR/init-before.hash"

npx @btst/codegen init --yes --framework nextjs --adapter memory --plugins "$MEMORY_PLUGIN_LIST" --skip-install > "$TEST_DIR/init-second.log" 2>&1
write_project_hash "$TEST_DIR/init-after.hash"

if [ "$(cat "$TEST_DIR/init-before.hash")" != "$(cat "$TEST_DIR/init-after.hash")" ]; then
	error "Second init run produced file changes"
	exit 1
fi
success "Second run was idempotent"

step "Verifying compile on the compatible memory scaffold"
success "Keeping generated BTST CSS imports from the selected plugins"

step "Compiling fixture project"
NEXT_PUBLIC_BASE_URL=http://localhost:3000 npm run build
success "Fixture build succeeded"

TEST_PASSED=true
success "All init checks passed"
