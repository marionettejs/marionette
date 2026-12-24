import plugin = require('marionette/eslint');

export const recommended = plugin.configs.recommended;
export const privateMemberRule = plugin.rules?.['no-private-framework-members'];
export const wiringRule = plugin.rules?.['no-unknown-view-wiring'];
