# Application integration

Install `HtmlDomApi` on the runtime before constructing Views or Regions. See the [working example](guide.md#marionette-integration-and-ownership). A View class override alone does not configure Regions. Keep UI selectors in the View that owns those elements. Put an editor in its own Region if unrelated list replacement must leave it untouched.

An OpenUI, A2UI, AG-UI or MCP Apps host should validate and reduce messages before rendering. Select a known View from a local registry. Keep unknown components inert. Maintain stable IDs across partial updates and use a changed key only to reset an incompatible subtree. Delegate allowlisted actions through View events. Keep transport, cancellation, protocol state and animation cleanup in the host. See [migration](MIGRATION.md).
