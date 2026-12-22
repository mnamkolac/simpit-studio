import { behaves } from './behaviour';
import { isJoystick } from './joystick';
import { reference } from './reference';

// One Pro Micro, one USB cable: DCS-BIOS and a joystick at the same time
behaves('run-quad', 'QUAD', reference());
isJoystick('run-quad-stick', 'QUAD', reference());
