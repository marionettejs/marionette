import './setup.mjs';
import {test} from 'node:test';
import {repeatMarkerOwnershipRegressions, repeatAsyncDisposalRegressions} from './repeat-permanent-removal.mjs';
test('3907: repeat removes owned markers and leaves borrowed anchors alone', repeatMarkerOwnershipRegressions);
test('3907: a removed async row disconnects and cannot reconnect or write late', repeatAsyncDisposalRegressions);
