import { behaves } from './behaviour';
import { warbird } from './reference';

// with the button that resets 23 breakers: it only says "in", so nothing is sent on release
behaves('run-f4u-port', 'PORT', warbird('f4u-1d'));
