import { behaves } from './behaviour';
import { variants } from './reference';

// PORT with a ribbon board on the same controller, and one selector spread over both
behaves('run-ribbon', 'PORT', variants());
