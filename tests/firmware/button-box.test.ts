import { isJoystick } from './joystick';
import { single } from './reference';

isJoystick('run-box-f', 'FRONT', single('button-box-56', 'F'));
isJoystick('run-box-q', 'QUAD', single('joystick', 'Q'));
