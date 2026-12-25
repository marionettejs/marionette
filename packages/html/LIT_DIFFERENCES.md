# Differences from lit-html 3.3.3

HTML 2 supports the synchronous subset listed in the [reference](guide.md). It rejects dynamic events and element-slot bindings. It uses distinct template and directive brands. The Marionette adapter caches bounded ranges by element. Same-parent keyed movement uses native `moveBefore` where available. No connection graph, compiler, hydration, server renderer or async commit is provided.

See [migration](MIGRATION.md) for removed features and the independent Lit adapter. The vendored upstream fixtures stay intact. The test harness runs retained core cases and the repeat, keyed and live suites. Six marker cases exercise the same element-position inputs with explicit rejection in HTML 2. Upstream's three skipped Symbol cases remain skipped.
