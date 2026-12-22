import './setup.mjs';
import {test} from 'node:test';
import {attributeMapTransitionRegressions} from './attribute-map-transitions.mjs';
for (const attribute of ['class', 'style']) {
  test(`3917: restores the exact original ${attribute} value after incremental updates`,
    () => attributeMapTransitionRegressions(attribute));
}
