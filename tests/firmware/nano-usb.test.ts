import { behaves } from './behaviour';
import { single } from './reference';

behaves('run-nano-usb', 'STBD', single('nano', 'S'));
behaves('run-uno-usb', 'FRONT', single('uno', 'F'));
