import marionette from 'marionette/eslint';

export default [
  { ignores: ['dist/**', '.agents/**', '.claude/**'] },
  marionette.configs.recommended,
];
