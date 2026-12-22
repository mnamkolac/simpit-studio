import { isJoystick } from './joystick';
import { universal } from './reference';
import { reports } from './reports';

// Every board on its own cable; the throttle board is a joystick as well
const set = () => universal({ P: { board: 'simpanel28', link: 'usb' }, Q: { board: 'pro-micro' }, F: { board: 'usb-panel-28' }, S: { board: 'nano' } });
reports('own cables', set);
isJoystick('run-link-stick', 'QUAD', set());
