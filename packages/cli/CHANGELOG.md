# @btst/codegen

## 6.2.3

### Patch Changes

- Generate the Tables backend for Next.js, React Router and TanStack Start. The generated permissions deny access until the host defines its authorization rules.
- 8fe89ff: Align the database adapters, backend plugins and generated apps with Better Auth 1.7.30, its utilities 0.5.2 and Better Call 1.4.6. Install the matching BTST database and adapter versions together so strict peer resolution uses one authentication stack.

## 6.2.3-beta.0

### Patch Changes

- Generate the Tables backend for Next.js, React Router and TanStack Start. The generated permissions deny access until the host defines its authorization rules.
- 8fe89ff: Align the database adapters, backend plugins and generated apps with Better Auth 1.7.30, its utilities 0.5.2 and Better Call 1.4.6. Install the matching BTST database and adapter versions together so strict peer resolution uses one authentication stack.

## 6.2.2

### Patch Changes

- Refresh the tested installation set to Core 6.2.2, Blog 1.1.2, CMS 1.2.1, and Search 1.1.0, including search relevance, accessible recovery, bounded Blog search fetching, and reverse-relationship improvements.

## 6.2.1

### Patch Changes

- Select Core `6.2.1` and Blog `1.1.1` in the tested installation set for the native Blog static rendering fix. Keep Newsletter on compatible stable `1.2.0` and leave unrelated package pins unchanged.

## 6.2.1-beta.0

### Patch Changes

- Render prefetched native Blog pages without page-wide Suspense so large static pages remain visible before JavaScript runs. Preserve permission checks, client error handling, and route lifecycle hooks. Keep lazy registry routes unchanged and update the CLI installation set to select the compatible Core and Blog fixes.

  Include the Newsletter beta's explicit Blog beta peer range so the combined installation passes strict peer checks.

## 6.2.0

### Minor Changes

- 9f62da9: Add the standalone Feedback package to codegen selection, scaffolding, and the tested installation set, with voting board, roadmap, and changelog routes.
- a0c2eee: Add the standalone Helpdesk package to plugin selection, the tested installation set, and framework scaffolds with customer identity and agent authorization guidance.
- 57ce430: Add opt-in notification lifecycle bridges for Comments, Kanban, Calendar, Feedback, and Helpdesk, with preference-aware delivery and CLI auto-wiring when Notifications is selected. Add Feedback status and Helpdesk message/update hooks, excluding internal notes from requester notifications.

### Patch Changes

- 5a7bfcf: Fix consecutive Blog editorial decisions staying stale when framework refreshes replace the protected editor snapshot. Editorial saves and revision restores refresh their authorized query data without overlapping route refreshes. Preserve identity, endpoint, and authorization-generation isolation.

  Reduce duplicate GitHub ownership lookups within each fresh release-gate observation. Publish the complete coordinated corrective beta installation set together.

  Preserve an archive-verified npm provisioning placeholder on `latest` while publishing its first beta to `next`.

## 6.2.0-beta.1

### Patch Changes

- Fix consecutive Blog editorial decisions staying stale when framework refreshes replace the protected editor snapshot. Editorial saves and revision restores refresh their authorized query data without overlapping route refreshes. Preserve identity, endpoint, and authorization-generation isolation.

  Reduce duplicate GitHub ownership lookups within each fresh release-gate observation. Publish the complete coordinated corrective beta installation set together.

## 6.2.0-beta.0

### Minor Changes

- 9f62da9: Add the standalone Feedback package to codegen selection, scaffolding, and the tested installation set, with voting board, roadmap, and changelog routes.
- a0c2eee: Add the standalone Helpdesk package to plugin selection, the tested installation set, and framework scaffolds with customer identity and agent authorization guidance.
- 57ce430: Add opt-in notification lifecycle bridges for Comments, Kanban, Calendar, Feedback, and Helpdesk, with preference-aware delivery and CLI auto-wiring when Notifications is selected. Add Feedback status and Helpdesk message/update hooks, excluding internal notes from requester notifications.

## 6.1.0

### Minor Changes

- Add optional Analytics lifecycle bridges, a School completion observer, and consent-gated CLI wiring for selected plugins.
- Select the tested Core 6.1, School 2.1, Calendar 1.2, CMS 1.1, Ecommerce 1.1 and Affiliate 1.1 cohort.
- Wire optional Media picker and upload integrations into generated layouts for selected Blog, CMS, Newsletter, School, Kanban and Form Builder plugins across all three frameworks.
- Auto-wire optional Affiliate browser attribution and verified payment conversion hooks, preserving Analytics callback composition.

## 6.0.0

- Select the stable Core 6.0.0, plugin 1.0.0 and Better Auth UI 3.0.3 installation set.

## 6.0.0-beta.0

Generate applications using Core v6 and the independently versioned plugin packages.
Install the exact tested package set, register required plugins, and compose optional
integrations when selected. Existing v5 feature import paths are replaced by their
owning package imports; see the v6 migration guide.
