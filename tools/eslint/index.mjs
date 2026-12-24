import noPrivateFrameworkMembers from '../../eslint-rules/no-private-framework-members.mjs';
import noUnknownViewWiring from '../../eslint-rules/no-unknown-view-wiring.mjs';

const rules = {
  'no-private-framework-members': noPrivateFrameworkMembers,
  'no-unknown-view-wiring': noUnknownViewWiring,
};

const plugin = {
  meta: { name: 'marionette' },
  rules,
};

plugin.configs = {
  recommended: {
    plugins: { marionette: plugin },
    rules: {
      'marionette/no-private-framework-members': 'error',
    },
  },
};

export default plugin;
