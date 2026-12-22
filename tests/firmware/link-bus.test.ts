import { universal } from './reference';
import { reports } from './reports';

// One cable to the PC: a main board, a SimPanel and a Nano on its bus
reports('one bus', () => universal({ P: { board: 'panel-56', link: 'main' }, F: { board: 'simpanel28' }, S: { board: 'nano-28' } }));
