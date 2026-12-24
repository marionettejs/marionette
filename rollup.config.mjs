import fs from 'node:fs';
import babel from '@rollup/plugin-babel';
import eslint from '@rollup/plugin-eslint';
import json from '@rollup/plugin-json';
import terser from '@rollup/plugin-terser';

const { version } = JSON.parse(
  fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')
);

const globals = {
  'backbone': 'Backbone',
  'underscore': '_',
  'backbone.radio': 'Backbone.Radio'
};

const now = new Date();
const year = now.getFullYear();

const banner = `/**
* @license
* MarionetteJS (Backbone.Marionette)
* ----------------------------------
* v${version}
*
* Copyright (c)${year} Derick Bailey, Muted Solutions, LLC.
* Distributed under MIT license
*
* http://marionettejs.com
*/\n\n`;

const footer = 'this && this.Marionette && (this.Mn = this.Marionette);';

export default [
  {
    input: 'src/backbone.marionette.js',
    external: ['underscore', 'backbone', 'backbone.radio'],
    output: [
      {
        file: 'lib/backbone.marionette.js',
        format: 'umd',
        // Preserve v4's handling of default-wrapped external dependencies.
        interop: 'compat',
        name: 'Marionette',
        exports: 'named',
        sourcemap: true,
        globals,
        banner,
        footer
      },
      {
        file: 'lib/backbone.marionette.esm.js',
        format: 'es'
      }
    ],
    plugins: [
      eslint({ exclude: ['package.json'] }),
      json(),
      babel({ babelHelpers: 'bundled' })
    ]
  },
  {
    input: 'src/backbone.marionette.js',
    external: ['underscore', 'backbone', 'backbone.radio'],
    output: [
      {
        file: 'lib/backbone.marionette.min.js',
        format: 'umd',
        // Preserve v4's handling of default-wrapped external dependencies.
        interop: 'compat',
        name: 'Marionette',
        exports: 'named',
        sourcemap: true,
        globals,
        banner,
        footer
      }
    ],
    plugins: [
      json(),
      babel({ babelHelpers: 'bundled' }),
      terser({ output: { comments: /@license/ }})
    ]
  }
]
