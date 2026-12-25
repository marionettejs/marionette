import marionette from 'marionette/eslint';

export default [
  { ignores: ['dist/**', '.agents/**', '.claude/**'] },
  marionette.configs.recommended,
  // Available from Marionette 5.3.0.
  marionette.rules['no-unknown-view-wiring'] ?
    { rules: { 'marionette/no-unknown-view-wiring': 'error' } } :
    {},
];
