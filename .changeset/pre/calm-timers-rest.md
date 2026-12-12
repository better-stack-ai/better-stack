---
"@btst/stack": patch
---

Avoid scheduling cleanup timers for shared queries during server rendering. The timers could retain completed requests and their data for ten minutes. Inactive browser queries still expire after ten minutes.
