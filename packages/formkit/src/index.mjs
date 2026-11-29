// Stable public names over the sole-owned runtime. Keep runtime changes separate.
export { FormKitView, mount, defaultConfig } from './runtime/index.mjs';
export { bindings } from './runtime/upstream-bindings.mjs';
export { formOptionsForScope, prepareFormKitScope } from './runtime/application-scope.mjs';
// Local candidate only: do not promote this export without native lifecycle and Pro review.
export { attachFormKitSpike as attachFormKit } from './runtime/index.mjs';
