import { isJoystick } from './joystick';
import { warbird } from './reference';

// everything DCS-BIOS can't move, as game controller buttons
isJoystick('run-f4u-extra', 'EXTRA', warbird('f4u-1d'));
