import './setup.mjs';
import {test} from 'node:test';
import {repeatMarkerOwnershipRegressions} from './repeat-permanent-removal.mjs';
test('3907: repeat removes both owned row markers', repeatMarkerOwnershipRegressions);
