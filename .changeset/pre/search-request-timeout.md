---
"@btst/plugin-search": minor
---

Set `overrides.search.requestTimeoutMs` on `StackProvider` to abort a stalled browser search and offer Retry search. The optional deadline includes reading the response body. Each retry starts a fresh timer.
