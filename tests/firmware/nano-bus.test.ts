import { behaves } from './behaviour';
import { single } from './reference';

// The usual DCS-BIOS board: another chip, another serial port
behaves('run-nano-bus', 'STBD', single('nano-28', 'S'));
