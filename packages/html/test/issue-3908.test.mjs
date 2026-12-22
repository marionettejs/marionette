import './setup.mjs';
import {test} from 'node:test';
import {asyncAppendCleanupRegressions, asyncAppendNothingRegressions} from './async-append-cleanup.mjs';
test('3908: clearing an asyncAppend binding removes initial content and its ref', asyncAppendNothingRegressions);
test('3908: replacing an asyncAppend stream disconnects old refs and ignores late values', asyncAppendCleanupRegressions);
