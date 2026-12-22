import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { relative, sep } from 'node:path';
import { rollup } from 'rollup';
import buildConfig from './rollup.config.mjs';
const packageRoot = fileURLToPath(new URL('./', import.meta.url));
const guideExamples = new Map([
  ['virtual:formkit-store-example', 'Synchronize a form with an application store'],
  ['virtual:formkit-review-recipe', 'Validate fields, project the submission payload'],
  ['virtual:formkit-ui-recipe', 'Test the form through its controls'],
]);
export default defineConfig(async() => {
  const bundle = await rollup(buildConfig);
  let sourceFiles;
  try { sourceFiles = bundle.watchFiles.filter(file => !file.includes('/node_modules/')); } finally { await bundle.close(); }
  return {
    root: packageRoot,
    plugins: [{
      name: 'formkit-guide-example',
      resolveId(id, importer) {
        if (id === './store-backed-form.js' && importer === '\0virtual:formkit-ui-recipe') {
          return '\0virtual:formkit-store-example';
        }
        if (guideExamples.has(id)) { return '\0' + id; }
      },
      load(id) {
        const heading = guideExamples.get(id.slice(1));
        if (!id.startsWith('\0') || !heading) { return; }
        const guide = readFileSync(new URL('guide.md', import.meta.url), 'utf8');
        const section = guide.split('## ' + heading)[1];
        const source = section?.match(/```js\n([\s\S]*?)```/)?.[1];
        if (!source) { throw new Error('Missing executable guide example: ' + heading); }
        return source;
      }
    }],
    resolve: { alias: [
      { find: /^@mnjs\/formkit\/components$/, replacement: fileURLToPath(new URL('src/components.mjs', import.meta.url)) },
      { find: /^@mnjs\/formkit$/, replacement: fileURLToPath(new URL('src/index.mjs', import.meta.url)) }
    ] },
    test: {
      name: '@mnjs/formkit', environment: 'jsdom', globals: false,
      include: ['test/**/*.spec.mjs'], restoreMocks: true, clearMocks: true,
      passWithNoTests: false,
      coverage: {
        provider: 'v8', include: sourceFiles.map(file => relative(packageRoot, file).split(sep).join('/')),
        reportsDirectory: 'coverage', reporter: ['text-summary', 'json-summary', 'lcov']
      }
    }
  };
});
