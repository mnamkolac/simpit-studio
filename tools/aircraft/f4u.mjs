// F4U-1D Corsair: where everything stands follows the pictures in the DCS manual, roughly and not to scale.
// Its DCS-BIOS list gives some positions the wrong names; the numbers here are those of the cockpit files.
import { axis, breaker, dead, gauge, joy, knob, lamp, lever, mech, panel, pull, push, resetAll, rot, three, tog, turn, wheel } from '../aircraft.mjs';

const RED = '#c9302c', CREAM = '#d9d4c4';
/** Bindings by number: k('Lights', { 0: 'Wing Dim' }) */
const k = (group, names) => ({ bind: Object.fromEntries(Object.entries(names).map(([v, n]) => [v, `${group} › ${n}`])) });
const lights = (id, label, at, name) => three(`PILOT_DISTRO_${id}_LIGHTS_SWITCH`, `${label} lights`, at, ['BRIGHT', 2], ['OFF', 1], ['DIM', 0], { name: `${label.toUpperCase()} LIGHTS`, ...k('Lights', { 0: `${name} Dim`, 1: `${name} Off`, 2: `${name} Bright` }) });
const rec = (color, at) => three(`PILOT_DISTRO_RECOGNITION_LIGHT_SWITCH_${color.toUpperCase()}`, `${color} recognition light`, at, ['FLASH', 2], ['OFF', 1], ['STEADY', 0], { name: `RECOG. ${color.toUpperCase()}`, ...k('Lights', { 0: `Recognition lights - ${color.toLowerCase()} - Steady`, 1: `Recognition lights - ${color.toLowerCase()} - Off`, 2: `Recognition lights - ${color.toLowerCase()} - Flash` }) });
const LEFT = [
  ['CB_L_GUN_LO', 'Gun L outer'], ['CB_L_GUN_LC', 'Gun L center'], ['CB_L_GUN_LI', 'Gun L inner'], ['CB_L_GUN_RI', 'Gun R inner'], ['CB_L_GUN_RC', 'Gun R center'], ['CB_L_GUN_RO', 'Gun R outer'],
  ['CB_L_GUN_HEATER', 'Gun heater'], ['CB_L_GUN_CAM_MOTOR', 'Camera motor'], ['CB_L_GUN_CAM_HEATER', 'Camera heater'], ['CB_L_SUN_SIGHT', 'Gun sight'], ['CB_L_ROCKETS_PANEL', 'Rocket panel'], ['CB_L_ROCKETS_BUTTON', 'Rocket button'],
  ['CB_L_RELEASE_L', 'Release left'], ['CB_L_RELEASE_C', 'Release center'], ['CB_L_RELEASE_R', 'Release right'], ['CB_L_BOMB_ARM', 'Bomb arming'], ['CB_L_WATER_PUMP', 'Water pump'],
];
const RIGHT = [['RIGHT_CIRCUIT_BREAKER_STARTER', 'Starter'], ['RIGHT_CIRCUIT_BREAKER_INSTRUMENT_RELAY', 'Instr. relay'], ['RIGHT_CIRCUIT_BREAKER_INERTIA_SWITCH', 'Inertia switch'], ['RIGHT_CIRCUIT_BREAKER_IFF_RADIO', 'IFF, radio'], ['RIGHT_CIRCUIT_BREAKER_EXTERNAL_LIGHTS', 'Exterior lights'], ['RIGHT_CIRCUIT_BREAKER_RECOGNITION_LIGHTS', 'Recog. lights']];
const cb = cols => ([id, label], i) => breaker(id, `${label} breaker`, [i % cols, Math.floor(i / cols)], { name: label.toUpperCase() });

export const aircraft = {
  id: 'f4u-1d', module: 'F4U-1D', order: 4, name: 'F4U-1D Corsair', shortName: 'F4U-1D',
  slots: [
    { id: 'P', name: 'PORT', where: 'Left side: wing fold, trims, gear, fuel', color: '#d8392d', ink: '#ffffff' },
    { id: 'Q', name: 'QUAD', where: 'Engine control unit, a small board that is a game controller', color: '#7c55d4', ink: '#ffffff' },
    { id: 'F', name: 'FRONT', where: 'Instrument panel, gun, bomb and rocket boxes', color: '#2c6fdb', ink: '#ffffff' },
    { id: 'S', name: 'STBD', where: 'Right side: distribution box, cooling flaps, radios', color: '#16a34a', ink: '#ffffff' },
    { id: 'J', name: 'EXTRA', where: 'The switches DCS-BIOS can\'t move, from all over the cockpit. A small board that is a game controller', color: '#e9a21a', ink: '#16130c' },
    { id: 'B', name: 'BREAKERS', where: 'The 23 circuit breakers. Leave it without a board if the one reset button is enough for you', color: '#0f9aa8', ink: '#ffffff' },
  ],
  skip: {
    GUN_BOX_LIGHT_INTENSITY: 'the cockpit does not react to it', DIRECTIONAL_GYRO_CAGE: 'the cockpit does not react to it', GYRO_HORIZON_CAGE: 'the cockpit does not react to it',
  },
  lights: [['PILOT_DISTRO_LEFT_PANEL_LIGHT_KNOB', 'P', 'Left console lamp, set by its knob'], ['PILOT_DISTRO_RIGHT_PANEL_LIGHT_KNOB', 'S', 'Right console lamp, set by its knob'], ['PILOT_DISTRO_LEFT_INSTRUMENT_BOARD_LIGHT_KNOB', 'F', 'Left instrument panel lamp, set by its knob'], ['PILOT_DISTRO_RIGHT_INSTRUMENT_BOARD_LIGHT_KNOB', 'F', 'Right instrument panel lamp, set by its knob'], ['PILOT_DISTRO_CHARTBOARD_LIGHT_KNOB', 'F', 'Chart board light, set by its knob']],
  texts: {
    intro: 'Laid out after the DCS cockpit. Every switch that DCS simulates is here.',
    unwired: 'Everything DCS-BIOS offers for the Corsair has a pin above. These need none, or do nothing in DCS.',
    rules: [
      '**The rest position has no contact:** the lower position of a two-way switch, the middle one of a three-way switch, ignition OFF, fuel MAIN, flaps UP, mixture CUT-OFF, supercharger NEUTRAL, gear DOWN.',
      '**Axes you fly with are USB game-controller axes** on the QUAD board (throttle, propeller governor).',
      '**EXTRA is a second game controller** for what DCS-BIOS can\'t move in the Corsair: tail hook, pitot heat, defroster, oxygen valves, emergency gear bottle, drop tank lock, gyro cages, sight brightness, stick buttons. They are drawn where they stand; run their wires to EXTRA.',
      '**Circuit breakers are a group and a board of their own.** The button RESET ALL BREAKERS on PORT pushes all 23 back in at once, so you can leave them out. The real aircraft has no such button.',
      '**Trims read the pointer:** a sensor or pot on the indicator. DCS takes the position as it is.',
      '**Covers get a reed switch**, so DCS sees the cover open before the switch moves.',
    ],
    sources: 'Sources: DCS-BIOS control list F4U-1D.json, the key names and cockpit files of DCS, the pictures in its manual.',
    drawingNote: 'Not to scale. Tags show the pin on its board.',
  },
  zones: [
    {
      id: 'left', name: 'Left side', title: 'LEFT SIDE  ·  seen from the seat', slot: 'P', forward: 'right',
      panels: [
        panel('wing', 'Wing fold and tail wheel', [24, 54], [5, 2], [
          tog('WING_LOCK', 'Wing hinge pin lock', [0, 0], ['LOCK', 1], ['UNLOCK', 0], { name: 'HINGE PINS', ...k('Flight Control', { 0: 'Wings, unlock', 1: 'Wings, lock' }) }),
          lever('WING_FOLD', 'Wing fold lever', [1, 0], [['FOLD', 2], ['STOP', 1], ['SPREAD', 0]], { cols: 2, span: 2, rest: 1, name: 'WING FOLD', knob: RED, ...k('Flight Control', { 0: 'Wings fold, spread', 1: 'Wings fold, stop', 2: 'Wings fold, fold' }) }),
          tog('TAIL_WHEEL_LOCK', 'Tail wheel lock', [0, 1], ['UNLOCK', 1], ['LOCK', 0], { name: 'TAIL WHEEL', ...k('Flight Control', { 0: 'Tail wheel, locked', 1: 'Tail wheel, unlocked' }) }),
          pull('DROP_LEFT', 'Emergency release, left', [3, 0], { name: 'RELEASE LEFT', ...k('Weapons', { 1: 'Left wing, emergency release ON' }) }), pull('DROP_RIGHT', 'Emergency release, right', [4, 0], { name: 'RELEASE RIGHT', ...k('Weapons', { 1: 'Right wing, emergency release ON' }) }),
          resetAll('cbreset', 'Reset all breakers', [3, 1], [...LEFT, ...RIGHT].map(b => b[0]), [0, 'hold'], { cols: 2, red: true, note: 'Pushes all 23 circuit breakers back in, whichever is out. The real aircraft has no such button.' }),
        ]),
        panel('cbl', 'Circuit breakers, left', [412, 54], [6, 3], LEFT.map(cb(6)), { slot: 'B' }),
        panel('trim', 'Trim', [24, 312], [5, 2], [
          knob('TRIM_AILERON', 'Aileron trim knob', [0, 0], { cols: 2, r: 20, text: 'pointer angle', name: 'AILERON TRIM', bind: { axis: 'Axis Commands › Trim bank' } }), knob('TRIM_RUDDER', 'Rudder trim knob', [0, 1], { cols: 2, r: 20, text: 'pointer angle', name: 'RUDDER TRIM', bind: { axis: 'Axis Commands › Trim yaw' } }),
          wheel('TRIM_ELEVATOR', 'Elevator trim wheel', [2, 0], { cols: 3, span: 2, text: 'pointer angle', name: 'ELEVATOR TRIM', bind: { axis: 'Axis Commands › Trim pitch' } }),
        ]),
        panel('ecu', 'Engine control unit', [412, 424], [7, 3], [
          axis('ECU_THROTTLE', 'Throttle', [0, 0], 'Axis Commands › Throttle lever', { span: 3, cols: 2, grip: true, knob: '#262626' }), axis('ECU_RPM', 'Propeller governor', [2, 0], 'Axis Commands › Propeller governor handle', { span: 3, name: 'PROP' }),
          lever('ECU_MIXTURE', 'Mixture lever', [3, 0], [['FULL', 3], ['RICH', 2], ['LEAN', 1], ['CUT-OFF', 0]], { span: 3, cols: 1.4, knob: RED, name: 'MIXTURE', ...k('Engine', { 0: 'Mixture, cutoff', 1: 'Mixture, auto lean', 2: 'Mixture, auto rich' }) }),
          lever('ECU_SUPERCHARGER', 'Supercharger lever', [4.5, 0], [['HIGH', 2], ['LOW', 1], ['NEUTR.', 0]], { span: 3, cols: 1.4, name: 'BLOWER', ...k('Engine', { 0: 'Supercharger, neutral', 1: 'Supercharger, low blower', 2: 'Supercharger, high blower' }) }),
          joy('Water injection switch', [6, 0], [['ON', 'Engine › Enable water injection']], { printed: [['ON'], ['OFF']], name: 'WATER INJECTION', restBind: 'Engine › Disable water injection', positionsText: 'ON / OFF' }),
        ], { slot: 'Q' }),
        panel('gear', 'Gear, fuel, hydraulics', [944, 54], [3, 4], [
          lever('GEAR_BRAKE_HANDLE', 'Landing gear and dive brake handle', [0, 0], [['BRAKES', 0], ['UP', 1], ['DOWN', 2]], { span: 2, cols: 1.4, name: 'GEAR', knob: CREAM, ...k('Flight Control', { 0: 'Airbrake, down', 1: 'Gears, up', 2: 'Gears, down' }), note: 'BRAKES lowers the wheels as dive brakes. The DCS-BIOS list names the positions wrongly; these numbers are from the cockpit files.' }),
          push('HYD_HAND_PUMP', 'Hydraulic hand pump', [2, 0], { name: 'HAND PUMP', positions: [['pumped', 1], ['back', 0]], spring: true, ...k('Hydro', { 1: 'Hand pump' }), note: 'A lever with a microswitch at one end: each stroke pumps once.' }),
          joy('Emergency gear bottle (CO2)', [2, 1], [['open', 'Hydro › Gears, emergency extraction']], { slot: 'J', draw: 'knob', red: true, name: 'EMERG. GEAR' }),
          rot('FUEL_SELECTOR', 'Fuel selector', [0, 2], [[90, 'MAIN', 1], [30, 'RESERVE', 2], [330, 'RIGHT', 3], [270, 'CENTER', 5], [210, 'LEFT', 4], [150, 'OFF', 0]], { cols: 3, name: 'FUEL', r: 20, tagDown: 32, dy: -6, note: 'OFF needs a contact of its own, so that a broken wire never shuts the fuel off.' }),
          tog('EMERGENCY_PRESSURE_RELEASE', 'Main tank air pressure valve', [1, 3], ['OPEN', 1], ['CLOSED', 0], { name: 'TANK PRESSURE', ...k('Engine', { 0: 'Main fuel tank air pressure valve CLOSE', 1: 'Main fuel tank air pressure valve OPEN' }) }),
        ]),
      ],
      notes: [{ x: 24, y: 590, w: 370, lines: [{ text: 'QUAD: throttle and governor are joystick axes', board: 'Q' }, { text: 'EXTRA: what DCS-BIOS can\'t move', board: 'J' }, { text: 'Spare', spare: 'P' }] }],
    },
    {
      id: 'front', name: 'Front', title: 'FRONT  ·  instrument panel, sight, bomb and rocket boxes', slot: 'F',
      panels: [
        panel('guns', 'Gun switch box', [24, 48], [7, 1], [
          three('GUN_BOX_CAMERA', 'Gun camera', [0, 0], ['FWD', 2], ['OFF', 1], ['GUN', 0], { name: 'CAMERA', assumed: 'Two sources in DCS disagree about 0 and 2: check it in the cockpit' }),
          tog('GUN_BOX_MASTER_ARM', 'Master arm', [1, 0], ['ON', 1], ['OFF', 0], { name: 'MASTER ARM', ...k('Weapons', { 0: 'Master arm OFF', 1: 'Master arm ON' }) }),
          tog('GUN_BOX_OUTBOARD', 'Outboard guns', [2, 0], ['ON', 1], ['OFF', 0], { name: 'OUTBOARD', ...k('Weapons', { flip: 'Guns, outboard selector' }) }), tog('GUN_BOX_CENTER', 'Center guns', [3, 0], ['ON', 1], ['OFF', 0], { name: 'CENTER', ...k('Weapons', { flip: 'Guns, center selector' }) }), tog('GUN_BOX_INBOARD', 'Inboard guns', [4, 0], ['ON', 1], ['OFF', 0], { name: 'INBOARD', ...k('Weapons', { flip: 'Guns, inboard selector' }) }),
          three('GUN_BOX_GUNSIGHT', 'Gunsight', [5, 0], ['LIMIT', 2], ['OFF', 1], ['ALT', 0], { name: 'GUN SIGHT', ...k('Weapons', { 1: 'Gunsight light OFF', 2: 'Gunsight light ON' }) }),
          axis(null, 'Gunsight brightness', [6, 0], 'Axis Commands › Gunsight light intensity', { slot: 'J', draw: 'knob', name: 'SIGHT LIGHT' }),
        ]),
        panel('defrost', 'Defroster', [556, 48], [2, 1], [joy('Windshield defroster', [0.5, 0], [['ON', 'Utility › Defrost, on']], { slot: 'J', draw: 'knob', name: 'DEFROSTER', restBind: 'Utility › Defrost, off', positionsText: 'ON / OFF' })]),
        panel('bombs', 'Bomb switch box', [728, 48], [4, 1], [
          tog('BOMB_BOX_RELEASE_L', 'Left wing release', [0, 0], ['ON', 1], ['OFF', 0], { name: 'L.H. RELEASE', ...k('Weapons', { 0: 'Left wing, release selector OFF', 1: 'Left wing, release selector ON' }) }), tog('BOMB_BOX_RELEASE_R', 'Right wing release', [1, 0], ['ON', 1], ['OFF', 0], { name: 'R.H. RELEASE', ...k('Weapons', { 0: 'Right wing, release selector OFF', 1: 'Right wing, release selector ON' }) }),
          three('BOMB_BOX_ARMING', 'Bomb arming', [2, 0], ['NOSE&TAIL', 0], ['SAFE', 1], ['TAIL', 2], { name: 'ARMING', assumed: 'By the DCS key names 0 is NOSE & TAIL; a note in its cockpit file says the opposite', ...k('Weapons', { 0: 'Arming selector NOSE/TAIL', 1: 'Arming selector SAFE', 2: 'Arming selector TAIL' }) }),
          tog('BOMB_BOX_RELEASE_PYLON', 'Pylon release', [3, 0], ['ON', 1], ['OFF', 0], { name: 'PYLON', ...k('Weapons', { 0: 'Pylon, release selector OFF', 1: 'Pylon, release selector ON' }) }),
        ]),
        panel('ip', 'Instrument panel', [24, 200], [14, 4], [
          lever('FLAPS_LEVER', 'Flap lever', [0, 0], [['UP', 0], ['10', 1], ['20', 2], ['30', 3], ['40', 4], ['50', 5]], { span: 2, rest: 0, name: 'FLAPS' }),
          rot('IGNITION_MAGS', 'Ignition switch', [1.1, 0], [[165, 'OFF', 0], [120, 'R', 1], [60, 'L', 2], [15, 'BOTH', 3]], { cols: 1.4, name: 'IGNITION', r: 17 }),
          pull('GUN_CHARGE_L', 'Gun charging knob, left', [0, 2], { positions: [['charged', 1], ['safe', 0]], name: 'CHARGE LEFT', ...k('Weapons', { 0: 'Guns, left, charge OFF', 1: 'Guns, left, charge ON' }) }), pull('GUN_CHARGE_R', 'Gun charging knob, right', [1.1, 2], { positions: [['charged', 1], ['safe', 0]], name: 'CHARGE RIGHT', ...k('Weapons', { 0: 'Guns, right, charge OFF', 1: 'Guns, right, charge ON' }) }),
          push('ROCKETS_FIRE', 'Rocket button', [1.3, 1], { red: true, name: 'ROCKETS', ...k('Weapons', { 1: 'Rockets fire button' }) }),
          joy('Drop tank lock', [0, 3], [['ATTACH', 'Weapons › Droppable tank lock: attach'], ['RELEASE', 'Weapons › Droppable tank lock: release']], { slot: 'J', cols: 1.4, printed: [['ATTACH'], ['LOCK'], ['RELEASE']], name: 'DROP TANK', restBind: 'Weapons › Droppable tank lock: lock', positionsText: 'ATTACH / LOCK / RELEASE' }),
          gauge('RPM', [2.8, 0]), gauge('ALTITUDE', [3.95, 0]), gauge('GYRO', [5.1, 0]), gauge('COMPASS', [6.25, 0]), gauge('HORIZON', [7.4, 0]), gauge('CLOCK', [8.55, 0]),
          knob('SET_ALTIMETER_PRESSURE', 'Altimeter setting knob', [3.95, 1], { name: 'ALTIMETER' }), turn('DIRECTIONAL_GYRO_SET', 'Directional gyro knob', [4.85, 1], { name: 'GYRO' }), turn('RADIO_COURSE_SET', 'Course knob', [6.25, 1], { name: 'COURSE' }),
          knob('GYRO_HORIZON_PITCH_TRIM_SET', 'Horizon pitch knob', [7.4, 1], { name: 'HORIZON PITCH', bind: { axis: 'Axis Commands › Gyro horizon pitch' } }), turn('CLOCK_ADJUSTMENT_ROTARY', 'Clock knob', [8.55, 1], { name: 'CLOCK' }),
          three('CLOCK_ADJUSTMENT_BUTTON', 'Clock knob, pushed or pulled', [9.6, 0], ['ADJUST', 2], ['', 1], ['RESET', 0], { spring: true, name: 'CLOCK' }), push('CLOCK_CHRONOMETER_START_STOP_RESET', 'Stopwatch button', [9.6, 1], { name: 'STOPWATCH' }), push('CLOCK_SET_DATE', 'Clock date button', [9.6, 2], { name: 'SET DATE' }),
          gauge('AIRSPEED', [2.8, 2]), gauge('MANIFOLD', [3.95, 2]), gauge('TURN', [5.1, 2]), gauge('CLIMB', [6.25, 2]), gauge('CYL TEMP', [7.4, 2]), gauge('ENGINE', [8.55, 2]),
          joy('Directional gyro cage', [4.6, 3], [['caged', 'Navigation › Directional gyro cage']], { slot: 'J', draw: 'push', name: 'GYRO CAGE', restBind: 'Navigation › Directional gyro uncage' }), joy('Horizon cage knob', [5.6, 3], [['caged', 'Navigation › Gyro horizon cage']], { slot: 'J', draw: 'push', name: 'HORIZON CAGE' }),
          lamp('DASH_STALL_WARN', 'Stall warning lamp', [2.6, 3], '#ff4a3d', { test: 'DASH_STALL_WARN_TEST', name: 'STALL' }), lamp('DASH_WATER_INJECT_LOW', 'Water low lamp', [3.6, 3], '#ffb21e', { name: 'WATER LOW' }), lamp('DASH_CARB_AIR_TEMP', 'Carburettor air temperature lamp', [6.6, 3], '#ffb21e', { name: 'CARB. AIR HOT' }),
          tog('CHARTBOARD_EXTEND', 'Chart board', [7.6, 3], ['OUT', 1], ['IN', 0], { name: 'CHART BOARD', ...k('Utility', { flip: 'Table' }) }),
          gauge('FUEL', [10.8, 0]), gauge('HYD PRESS', [11.95, 0]), gauge('VOLTS', [10.8, 1]), gauge('WATER', [11.95, 1]), gauge('G', [11.95, 2]), push('VOLTAMMETER_VOLTS_AMPS_BUTTON', 'Volts and amps button', [10.8, 2], { name: 'VOLTS / AMPS', ...k('Electro', { 1: 'Volts/Amps button' }) }), push('ACCELEROMETER_RESET_BUTTON', 'Accelerometer reset', [11.95, 3], { name: 'G RESET', ...k('Utility', { 1: 'Accelerometer reset' }) }),
        ], { style: 'instrument', cw: 81, rh: 106 }),
        panel('rockets', 'Rocket station box Mk 3', [24, 658], [6, 1], [
          tog('ROCKET_STATION_ARM_SAFE', 'Rockets arm', [0, 0], ['ARM', 1], ['SAFE', 0], { name: 'ARM' }), tog('ROCKET_STATION_ON_OFF', 'Rocket box power', [1, 0], ['ON', 1], ['OFF', 0], { guard: 'ROCKET_STATION_ON_OFF_COVER', name: 'POWER' }), tog('ROCKET_STATION_SINGLE_AUTO', 'Rockets single or auto', [2, 0], ['AUTO', 1], ['SINGLE', 0], { name: 'MODE' }),
          push('ROCKET_STATION_SELECTOR_PULL', 'Rocket station selector', [3, 0], { name: 'STATION', positions: [['pulled', 1], ['in', 0]], spring: true, note: 'Each pull goes to the next station.' }), knob('ROCKET_STATION_DIMMING_LIGHT', 'Rocket box dimmer', [4, 0], { name: 'DIMMER' }), lamp('ROCKET_STATION_READY_LIGHT', 'Rockets ready lamp', [5, 0], '#3fe060', { name: 'READY' }),
        ]),
        panel('bat', 'BAT bomb', [484, 658], [6, 1], [
          three('BAT_BOMB_RADAR_ON_OFF', 'BAT radar', [0, 0], ['RUN', 2], ['MIN', 1], ['OFF', 0], { name: 'RADAR' }), knob('BAT_BOMB_GAIN', 'BAT gain', [1, 0], { name: 'GAIN' }), knob('BAT_BOMB_SCOPE_BRIGHTNESS', 'BAT scope brightness', [2, 0], { name: 'SCOPE' }),
          push('BAT_BOMB_SEARCH_MODE', 'BAT search button', [3, 0], { name: 'SEARCH', ...k('Weapons', { 1: 'BAT Bomb Search Mode' }) }), push('BAT_BOMB_LOCK_TARGET', 'BAT lock button', [4, 0], { name: 'LOCK', ...k('Weapons', { 1: 'BAT Bomb Lock' }) }), lamp('BAT_BOMB_TARGET_ALARM_LIGHT', 'BAT target lamp', [5, 0], '#ff4a3d', { name: 'TARGET' }),
        ]),
        panel('stick', 'Control stick', [944, 658], [3, 1], [
          joy('Gun trigger', [0, 0], [['pressed', 'Weapons › Guns fire button']], { slot: 'J', draw: 'push', name: 'GUNS' }), joy('Weapon release button', [2, 0], [['pressed', 'Weapons › Weapons release button']], { slot: 'J', draw: 'push', red: true, name: 'BOMBS' }),
        ], { style: 'floor' }),
      ],
      notes: [{ x: 24, y: 812, w: 520, lines: [{ text: 'Stick, gyro cages, defroster, drop tank lock and sight light go to EXTRA', board: 'J' }, { text: 'Spare', spare: 'F' }] }],
    },
    {
      id: 'right', name: 'Right side', title: 'RIGHT SIDE  ·  seen from the seat', slot: 'S', forward: 'left',
      panels: [
        panel('cool', 'Cooling flaps', [24, 54], [3, 1], [
          three('COOLING_FLAPS_OIL', 'Oil cooler flaps', [0, 0], ['OPEN', 2], ['HOLD', 1], ['CLOSE', 0], { spring: true, name: 'OIL COOLER', ...k('Engine', { 0: 'Oil cooler: close', 2: 'Oil cooler: open' }) }), three('COOLING_FLAPS_INTERCOOLER', 'Intercooler flaps', [1, 0], ['OPEN', 2], ['HOLD', 1], ['CLOSE', 0], { spring: true, name: 'INTERCOOLER', ...k('Engine', { 0: 'Intercooler: close', 2: 'Intercooler: open' }) }),
          three('COOLING_FLAPS_ENGINE', 'Cowl flaps', [2, 0], ['OPEN', 2], ['HOLD', 1], ['CLOSE', 0], { spring: true, name: 'COWL', ...k('Engine', { 0: 'Cowl flaps: close', 2: 'Cowl flaps: open' }) }),
        ]),
        panel('hook', 'Arresting hook', [24, 206], [3, 2], [
          joy('Arresting hook lever', [0, 0], [['UP', 'Flight Control › Hook, up'], ['DOWN', 'Flight Control › Hook, down']], { slot: 'J', cols: 3, span: 2, draw: 'lever', printed: [['UP'], ['PARKING'], ['DOWN']], rest: 1, name: 'HOOK', restBind: 'Flight Control › Hook, parking', positionsText: 'UP / PARKING / DOWN' }),
        ]),
        panel('distro', 'Distribution box', [268, 54], [8, 3], [
          tog('PILOT_DISTRO_BATTERY_SWITCH', 'Battery', [0, 0], ['ON', 1], ['OFF', 0], { ...k('Electro', { 0: 'Battery, off', 1: 'Battery, on' }) }), tog('PILOT_DISTRO_STARTER_SWITCH', 'Starter', [1, 0], ['START', 1], ['OFF', 0], { spring: 'START', guard: 'PILOT_DISTRO_STARTER_SWITCH_COVER', ...k('Engine', { 1: 'Starter' }) }),
          tog('PILOT_DISTRO_PRIMER_SWITCH', 'Primer', [2, 0], ['ON', 1], ['OFF', 0], { spring: 'ON', ...k('Engine', { 1: 'Primer' }) }), tog('PILOT_DISTRO_FUEL_PUMP_SWITCH', 'Fuel pump', [3, 0], ['ON', 1], ['OFF', 0], { ...k('Engine', { 0: 'Fuel pump, off', 1: 'Fuel pump, on' }) }),
          tog('PILOT_DISTRO_COCKPIT_LIGHTS_SWITCH', 'Cockpit lights', [4, 0], ['ON', 1], ['OFF', 0], { ...k('Lights', { 0: 'Cockpit lights OFF', 1: 'Cockpit lights ON' }) }), joy('Pitot heater', [5, 0], [['ON', 'Pitot › Pitot heat, on']], { slot: 'J', printed: [['ON'], ['OFF']], restBind: 'Pitot › Pitot heat, off', positionsText: 'ON / OFF' }),
          dead('Approach light', [6, 0], { printed: [['ON'], ['OFF']], signals: ['PILOT_DISTRO_APPROACH_LIGHTS_SWITCH'] }), dead('Heated suit', [7, 0], { printed: [['ON'], ['OFF']] }),
          three('PILOT_DISTRO_EXTERIOR_LIGHTS_SWITCH', 'Exterior lights', [0, 1], ['ON', 2], ['OFF', 1], ['FLASH', 0], { ...k('Lights', { 0: 'Exterior lights Flash', 1: 'Exterior lights Off', 2: 'Exterior lights On' }) }),
          lights('SECTION', 'Section', [1, 1], 'Section'), lights('FORMATION', 'Formation', [2, 1], 'Formation'), lights('WING', 'Wing', [3, 1], 'Wing'), lights('TAIL', 'Tail', [4, 1], 'Tail'), rec('Red', [5, 1]), rec('Green', [6, 1]), rec('Amber', [7, 1]),
          ...[['LEFT_INSTRUMENT_BOARD', 'Left instrument light', 'Left instr. board'], ['LEFT_PANEL', 'Left console light', 'Left panel'], ['CHARTBOARD', 'Chart board light', 'Chartboard'], ['RIGHT_PANEL', 'Right console light', 'Right panel'], ['RIGHT_INSTRUMENT_BOARD', 'Right instrument light', 'Right instr. board']].map(([id, label, name], i) => knob(`PILOT_DISTRO_${id}_LIGHT_KNOB`, `${label} knob`, [i * 1.6, 2], { cols: 1.6, name: label.toUpperCase(), bind: { axis: `Axis Commands › ${name} light intensity` } })),
        ]),
        panel('cbr', 'Circuit breakers, right', [872, 54], [3, 2], RIGHT.map(cb(3)), { slot: 'B', title: 'CIRCUIT BREAKERS' }),
        panel('canopy', 'Canopy', [872, 312], [3, 1], [
          tog('CANOPY_HANDLE', 'Canopy handle', [0, 0], ['OPEN', 1], ['CLOSED', 0], { name: 'CANOPY', assumed: 'DCS doesn\'t name the positions: 1 is taken as OPEN', ...k('Canopy', { 0: 'Canopy close', 1: 'Canopy open' }) }), pull('CANOPY_JETTISON_HANDLES', 'Canopy jettison handles', [1, 0], { cols: 2, name: 'JETTISON CANOPY', ...k('Canopy', { 1: 'Canopy jettison' }) }),
          mech('Mirrors', [0, 0], 'Turn the real mirrors by hand.', { draw: 'none', signals: ['MIRROR_ADJUST_LEFT', 'MIRROR_ADJUST_CENTER', 'MIRROR_ADJUST_RIGHT'] }), mech('Lamp filters, UV or white', [0, 0], 'Rings on the four cockpit lamps. Your own lamps do it by themselves.', { draw: 'none', signals: ['INTERIOR_PANEL_LAMP_LEFT', 'INTERIOR_PANEL_LAMP_RIGHT', 'INTERIOR_INSTRUMENT_BOARD_LAMP_LEFT', 'INTERIOR_INSTRUMENT_BOARD_LAMP_RIGHT'] }),
        ]),
        panel('c38', 'Range receiver C-38', [268, 424], [5, 2], [
          rot('RECEIVER_C38_CHANNEL_SELECT_SWITCH', 'C-38 channel', [0, 0], [[170, '1', 0], [138, '2', 1], [106, '3', 2], [74, '4', 3], [42, '5', 4], [10, '6', 5]], { cols: 2, name: 'CHANNEL', r: 17 }),
          tog('RECEIVER_C38_CW_VOICE_SWITCH', 'C-38 CW or voice', [2, 0], ['VOICE', 1], ['CW', 0], { name: 'MODE' }), tog('RECEIVER_C38_RECEIVER_A_SWITCH', 'C-38 receiver A', [3, 0], ['ON', 1], ['OFF', 0], { name: 'RECEIVER A' }), tog('RECEIVER_C38_RECEIVER_C_SWITCH', 'C-38 receiver C', [4, 0], ['ON', 1], ['OFF', 0], { name: 'RECEIVER C' }),
          knob('RECEIVER_C38_VOLUME_ROTARY', 'C-38 volume', [0, 1], { name: 'VOLUME' }), knob('RECEIVER_C38_NOISE_LEVEL_ROTARY', 'C-38 noise level', [1, 1], { name: 'NOISE' }), knob('RECEIVER_C38_PITCH_ROTARY', 'C-38 pitch', [2, 1], { name: 'PITCH' }), knob('RECEIVER_C38_SENSITIVITY_ROTARY', 'C-38 sensitivity', [3, 1], { name: 'SENSITIVITY' }),
        ]),
        panel('c26', 'Receiver C-26', [656, 464], [3, 1], [
          tog('RECEIVER_C26_CW_VOICE_SWITCH', 'C-26 CW or voice', [0, 0], ['VOICE', 1], ['CW', 0], { name: 'MODE' }), knob('RECEIVER_C26_FREQUENCY_ROTARY', 'C-26 frequency', [1, 0], { name: 'FREQUENCY' }), knob('RECEIVER_C26_SENSITIVITY_ROTARY', 'C-26 sensitivity', [2, 0], { name: 'SENSITIVITY' }),
        ]),
        panel('c30', 'Transmitter C-30A', [900, 464], [3, 1], [
          tog('C30A_ON_OFF_SWITCH', 'C-30A power', [0, 0], ['ON', 1], ['OFF', 0], { name: 'POWER' }),
          rot('C30A_CHANNEL_SELECTOR', 'C-30A channel', [1, 0], [[165, 'A', 0], [120, 'B', 1], [60, 'C', 2], [15, 'D', 3]], { cols: 2, name: 'CHANNEL', r: 17 }),
          dead('C-30A CW or voice', [0, 0], { draw: 'none', signals: ['C30A_CW_VOICE_SWITCH'], note: 'DCS-BIOS lists it, but the cockpit doesn\'t react to it.' }),
          mech('C-30A frequencies', [0, 0], 'The four frequencies are set in the DCS mission editor.', { draw: 'none', signals: ['RADIO_C_30A'] }),
        ]),
        panel('oxygen', 'Oxygen', [24, 464], [3, 1], [
          joy('Oxygen bottle valve', [0, 0], [['open', 'Oxygene › O2 cylinder valve ON']], { slot: 'J', draw: 'knob', name: 'BOTTLE', restBind: 'Oxygene › O2 cylinder valve OFF' }), joy('Oxygen diluter valve', [1, 0], [['ON', 'Oxygene › Air dilution valve ON']], { slot: 'J', printed: [['ON'], ['OFF']], name: 'DILUTER', restBind: 'Oxygene › Air dilution valve OFF', positionsText: 'ON / OFF' }),
          joy('Oxygen emergency bypass', [2, 0], [['open', 'Oxygene › O2 emergency bypass valve ON']], { slot: 'J', draw: 'knob', red: true, name: 'BYPASS', restBind: 'Oxygene › O2 emergency bypass valve OFF' }),
        ]),
      ],
      notes: [{ x: 656, y: 610, w: 520, lines: [{ text: 'Hook, oxygen and pitot heater go to EXTRA', board: 'J' }, { text: 'Spare', spare: 'S' }] }],
    },
  ],
};
