import './setup.mjs';
import {test} from 'node:test';
import {commentCloseRegressions, propertyBoundaryRegressions} from './public-regressions.mjs';
test('browser comment endings preserve binding parsing and event rejection', commentCloseRegressions);

test('property callbacks and opaque foreign template values preserve public boundaries', () => propertyBoundaryRegressions(process.execArgv.includes('--conditions=development')));
