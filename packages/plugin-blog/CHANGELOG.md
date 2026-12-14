# @btst/plugin-blog

## 1.1.3

### Patch Changes

- 8fe89ff: Align the database adapters, backend plugins and generated apps with Better Auth 1.7.30, its utilities 0.5.2 and Better Call 1.4.6. Install the matching BTST database and adapter versions together so strict peer resolution uses one authentication stack.
- Updated dependencies [8fe89ff]
  - @btst/stack@6.2.4

## 1.1.3-beta.0

### Patch Changes

- 8fe89ff: Align the database adapters, backend plugins and generated apps with Better Auth 1.7.30, its utilities 0.5.2 and Better Call 1.4.6. Install the matching BTST database and adapter versions together so strict peer resolution uses one authentication stack.
- Updated dependencies [8fe89ff]
  - @btst/stack@6.2.4-beta.0

## 1.1.2

### Patch Changes

- Bound Blog search fetching and pagination while preserving literal and editorial fallbacks, and declare the publication/creation-time index in the plugin schema.

## 1.1.1

### Patch Changes

- Render prefetched native Blog list, article, and tag pages without page-wide Suspense so their static HTML remains visible before JavaScript runs. Preserve permission checks, error handling, and route lifecycle hooks; lazy registry routes retain their loading boundaries.
- Updated dependencies
  - @btst/stack@6.2.1

## 1.1.1-beta.0

### Patch Changes

- Render prefetched native Blog pages without page-wide Suspense so large static pages remain visible before JavaScript runs. Preserve permission checks, client error handling, and route lifecycle hooks. Keep lazy registry routes unchanged and update the CLI installation set to select the compatible Core and Blog fixes.
- Updated dependencies
  - @btst/stack@6.2.1

## 1.1.0

### Minor Changes

- fb9b362: Publish the current feature set for coordinated beta verification. Include Blog editorial review and revisions, comment and media page overrides, conditional forms and file uploads, Job Board and School bridges, Newsletter recovery, and the updated shared UI. Refresh the API-reference and route-reference packages in the tested installation set.

  Open editable Blog drafts in their request-aware editor while preserving published and read-only post links.

### Patch Changes

- 5a7bfcf: Fix consecutive Blog editorial decisions staying stale when framework refreshes replace the protected editor snapshot. Editorial saves and revision restores refresh their authorized query data without overlapping route refreshes. Preserve identity, endpoint, and authorization-generation isolation.

  Reduce duplicate GitHub ownership lookups within each fresh release-gate observation. Publish the complete coordinated corrective beta installation set together.

  Preserve an archive-verified npm provisioning placeholder on `latest` while publishing its first beta to `next`.
- 83762ab: Isolate private Blog revision history across account and authorization changes, and suppress cached history while identity resolution fails or remains pending. Bound Search snippet input before processing malformed markup to limit server work.
- Updated dependencies [5a7bfcf]
- Updated dependencies [78d330f]
- Updated dependencies [de9a5b5]
  - @btst/stack@6.2.0

## 1.1.0-beta.1

### Patch Changes

- Fix consecutive Blog editorial decisions staying stale when framework refreshes replace the protected editor snapshot. Editorial saves and revision restores refresh their authorized query data without overlapping route refreshes. Preserve identity, endpoint, and authorization-generation isolation.

  Reduce duplicate GitHub ownership lookups within each fresh release-gate observation. Publish the complete coordinated corrective beta installation set together.
- Updated dependencies
  - @btst/stack@6.2.0-beta.1

## 1.1.0-beta.0

### Minor Changes

- Publish the current feature set for coordinated beta verification. Include Blog editorial review and revisions, comment and media page overrides, conditional forms and file uploads, Job Board and School bridges, Newsletter recovery, and the updated shared UI. Refresh the API-reference and route-reference packages in the tested installation set.

### Patch Changes

- Open editable drafts in the request-aware editor instead of a static public post URL.
- 83762ab: Isolate private Blog revision history across account and authorization changes, and suppress cached history while identity resolution fails or remains pending. Bound Search snippet input before processing malformed markup to limit server work.
- Updated dependencies [78d330f]
- Updated dependencies [de9a5b5]
  - @btst/stack@6.2.0-beta.0

## 1.0.0

- Release the extracted plugin after beta validation with Core >=6.0.0 <7.0.0 support.

## 1.0.0-beta.0

### Major Changes

- Extract Blog from Core into its own package. Requires @btst/stack 6.
