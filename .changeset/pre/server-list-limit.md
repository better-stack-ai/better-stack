---
"@btst/plugin-cms": minor
---

Set `maxListOperationPageSize` to request larger pages from server-side `listContentItems` calls while retaining the HTTP and relation limits. An omitted collection limit now respects a configured maximum below 20.
