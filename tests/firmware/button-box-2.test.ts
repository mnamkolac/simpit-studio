import { setOverride } from '../../src/core/project';
import { isJoystick } from './joystick';
import { single } from './reference';

// The panel has eight pots and a joystick six axes: two stay unwired, as the page asks for
isJoystick('run-box-i', 'INSTR', single('button-box-56', 'I', p => setOverride(setOverride(p, 'dimmer#0', 'none'), 'wingspan#0', 'none')));
