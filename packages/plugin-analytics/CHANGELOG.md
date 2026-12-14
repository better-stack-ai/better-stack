# @btst/plugin-analytics

## 1.3.1

### Patch Changes

- 8fe89ff: Align the database adapters, backend plugins and generated apps with Better Auth 1.7.30, its utilities 0.5.2 and Better Call 1.4.6. Install the matching BTST database and adapter versions together so strict peer resolution uses one authentication stack.
- Updated dependencies [8fe89ff]
  - @btst/stack@6.2.4

## 1.3.1-beta.1

### Patch Changes

- 8fe89ff: Align the database adapters, backend plugins and generated apps with Better Auth 1.7.30, its utilities 0.5.2 and Better Call 1.4.6. Install the matching BTST database and adapter versions together so strict peer resolution uses one authentication stack.
- Updated dependencies [8fe89ff]
  - @btst/stack@6.2.4-beta.0

## 1.3.0

### Minor Changes

- 7ad7e0e: Move funnel editing into an accessible side dialog and add a compact analytics overview with selectable metric charts, equal-duration comparisons, per-page and route sparklines, audience/campaign/hostname breakdowns, and event visitor counts. Add bounded first-touch UTM collection, OS detection, trusted country resolution, and explicit environment/route configuration. Requires additive nullable pageView and customEvent columns before backend deployment; see the analytics migration guide. Existing bounce and duration definitions are unchanged.

## 1.2.0

### Minor Changes

- 75fc257: Add route-restricted AI authoring tools for Form Builder, Newsletter, CMS, Kanban, and School, with validated client handlers and read-only summary context for administrative dashboards. Source plugins use the optional Core page-context bridge and do not require AI Chat.
- 25a6b4b: Add opt-in anonymous experiment exposure tracking and protected per-variant conversion reports, with UTC-day attribution and separate configuration fingerprints.

### Patch Changes

- 5a7bfcf: Fix consecutive Blog editorial decisions staying stale when framework refreshes replace the protected editor snapshot. Editorial saves and revision restores refresh their authorized query data without overlapping route refreshes. Preserve identity, endpoint, and authorization-generation isolation.

  Reduce duplicate GitHub ownership lookups within each fresh release-gate observation. Publish the complete coordinated corrective beta installation set together.

  Preserve an archive-verified npm provisioning placeholder on `latest` while publishing its first beta to `next`.
- Updated dependencies [5a7bfcf]
- Updated dependencies [78d330f]
- Updated dependencies [de9a5b5]
  - @btst/stack@6.2.0

## 1.2.0-beta.1

### Patch Changes

- Fix consecutive Blog editorial decisions staying stale when framework refreshes replace the protected editor snapshot. Editorial saves and revision restores refresh their authorized query data without overlapping route refreshes. Preserve identity, endpoint, and authorization-generation isolation.

  Reduce duplicate GitHub ownership lookups within each fresh release-gate observation. Publish the complete coordinated corrective beta installation set together.
- Updated dependencies
  - @btst/stack@6.2.0-beta.1

## 1.2.0-beta.0

### Minor Changes

- 75fc257: Add route-restricted AI authoring tools for Form Builder, Newsletter, CMS, Kanban, and School, with validated client handlers and read-only summary context for administrative dashboards. Source plugins use the optional Core page-context bridge and do not require AI Chat.
- 25a6b4b: Add opt-in anonymous experiment exposure tracking and protected per-variant conversion reports, with UTC-day attribution and separate configuration fingerprints.

### Patch Changes

- Updated dependencies [78d330f]
- Updated dependencies [de9a5b5]
  - @btst/stack@6.2.0-beta.0

## 1.1.0

### Minor Changes

- Add optional Analytics lifecycle bridges, a School completion observer, and consent-gated CLI wiring for selected plugins.
- Preserve enrollment events when a failed paid-enrollment callback retries after course completion.

## 1.0.0

- Release the extracted plugin after beta validation with Core >=6.0.0 <7.0.0 support.

## 1.0.0-beta.0

Initial independent package for Core v6. Preserves existing Analytics routes, authorization, event identities, query partitions, tracker privacy and dashboard behavior.
