import './setup.mjs';
import {test} from 'node:test';
import {attributeMapTransitionRegressions, attributeNoChangeRegressions} from './attribute-map-transitions.mjs';
for (const attribute of ['class', 'style']) {
  test(`3917: restores the exact original ${attribute} value after incremental updates`,
    () => attributeMapTransitionRegressions(attribute));
}
test('3917: initial static text, pending until and keyed noChange preserve their contracts', attributeNoChangeRegressions);
