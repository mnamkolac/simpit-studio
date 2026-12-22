// P-47D-40 Thunderbolt: where everything stands follows the pictures in the DCS manual, roughly and not to scale.
import { axis, breaker, dead, gauge, joy, knob, lamp, lever, mech, panel, pull, push, resetAll, rot, three, tog, turn, vhfBox, wheel } from '../aircraft.mjs';

const RED = '#c9302c', CREAM = '#d9d4c4';
const cb = (id, label, at, bind) => breaker(id, `${label} breaker`, at, { reset: true, name: label.toUpperCase(), bind: { 1: `Main Switch Box › ${bind} Circuit Breaker RESET` } });
const BREAKERS = [
  ['MSB_CB_GUN_LI', 'Guns L inboard', 'Left Wing Inboard Guns'], ['MSB_CB_GUN_LO', 'Guns L outboard', 'Left Wing Outboard'], ['MSB_CB_GUN_RI', 'Guns R inboard', 'Right Wing Inboard Guns'], ['MSB_CB_GUN_RO', 'Guns R outboard', 'Right Wing Outboard Guns'],
  ['MSB_CB_GUNRELAY', 'Gun relay, camera', 'Gun Relay'], ['MSB_CB_GUNSIGHT', 'Gun sight, water inj.', 'Gun Sight, Camera, and Water Injection'], ['MSB_CB_BOMBS', 'Bomb and tank release', 'Drop Ordinance'],
  ['MSB_CB_FPUMP', 'Fuel pumps', 'Fuel Pumps'], ['MSB_CB_OILCLR', 'Oil cooler', 'Oil Cooler Shutter'], ['MSB_CB_INTRCLR', 'Intercooler', 'Intercooler Shutter'], ['MSB_CB_CANOPY', 'Canopy motor', 'Canopy Motor'], ['MSB_CB_CRFLAPS', 'Dive flaps', 'Compressibility Recovery Flaps Motor'], ['MSB_CB_PITOT', 'Pitot heat, starter', 'Pitot Head Heater and Starter'], ['PROP_CB', 'Propeller governor', 'Propeller Governor'],
  ['MSB_CB_LLIGHT', 'Landing light', 'Landing Light'], ['MSB_CB_NLIGHT', 'Position lights', 'Position Lights and Landing Light Motor'], ['MSB_CB_RLIGHT', 'Recog. lights', 'Recognition and Interaircraft Lights'], ['MSB_CB_CLIGHT', 'Cockpit lights', 'Cockpit and Light and Instrumentation'], ['MSB_CB_WARN', 'Warning lamps', 'Warning Lamps and Instrumentation'], ['MSB_CB_RADIO', 'Radio', 'Radio'],
];
const light = (id, name) => { const k = n => `Recognition Lights Control Box › ${name} Recognition Light Mode ${n}`; return { name: name.toUpperCase(), bind: { 0: k('KEY'), 1: k('OFF'), 2: k('STEADY') } }; };
const cover = 'Only the D-30 has it.';

export const aircraft = {
  id: 'p-47d', module: 'P-47D', order: 3, name: 'P-47D-40 Thunderbolt', shortName: 'P-47D',
  slots: [
    { id: 'P', name: 'PORT', where: 'Left side: main switch box, trims, fuel, levers', color: '#d8392d', ink: '#ffffff' },
    { id: 'Q', name: 'QUAD', where: 'Throttle quadrant, plus the switches DCS-BIOS can\'t move. A small board that is a game controller', color: '#7c55d4', ink: '#ffffff' },
    { id: 'F', name: 'FRONT', where: 'Instrument panel, gunsight, armament, stick', color: '#2c6fdb', ink: '#ffffff' },
    { id: 'S', name: 'STBD', where: 'Right side: radio, recognition lights, canopy', color: '#16a34a', ink: '#ffffff' },
    { id: 'B', name: 'BREAKERS', where: 'The 20 circuit breakers. Leave it without a board if the one reset button is enough for you', color: '#0f9aa8', ink: '#ffffff' },
  ],
  skip: {
    STICK_HIDE: 'only hides the stick', OXY_AUTOMIX: 'the cockpit does not react to it', OXY_BYPASS: 'the cockpit does not react to it', IFF_DESTR_1: 'the cockpit does not react to it', IFF_DESTR_2: 'the cockpit does not react to it', COWL_FLAP_SW: 'can only open',
    ...Object.fromEntries(['L_WING_BOMB_SW', 'R_WING_BOMB_SW', 'B_WING_BOMB_SW', 'L_CHEM_SW', 'R_CHEM_SW'].flatMap(s => [[s, cover], [`${s}_C`, cover]])),
  },
  lights: [['MSB_UV', 'P', 'Left UV lamp (C-5), set by the instrument light rheostat'], ['MSB_UV', 'S', 'Right UV lamp (C-5), set by the instrument light rheostat'], ['MSB_COMPASS', 'F', 'Compass light, set by its rheostat']],
  texts: {
    intro: 'Laid out after the DCS cockpit of the P-47D-40. The D-30 differs in the armament panel: it has covered bomb switches in place of the arming and rocket panels.',
    unwired: 'Everything DCS-BIOS offers for the P-47D-40 has a pin above. These need none, or do nothing in DCS.',
    rules: [
      '**The rest position has no contact:** the lower position of a two-way switch, the middle one of a three-way switch, ignition OFF, fuel MAIN, external tank BELLY, propeller AUTO, rockets OFF, gear DOWN, VHF OFF.',
      '**Axes you fly with are USB game-controller axes** on the QUAD board (throttle, boost, propeller, mixture). DCS-BIOS has no throttle for this aircraft, so the throttle needs a board that can be a game controller.',
      '**Six switches are game controller buttons on QUAD,** because DCS-BIOS can\'t move them: both oxygen levers, cowl flaps, both detonator buttons. They are drawn where they stand; run their wires to QUAD.',
      '**Circuit breakers are a group and a board of their own.** Each is a push button that resets its breaker. The button RESET ALL BREAKERS on PORT resets all 20 at once, so you can leave the breakers out. The real aircraft has no such button.',
      '**Trims read the pointer:** a sensor or pot on the indicator. DCS takes the position as it is.',
      '**Guards get a reed switch**, so DCS sees the cover open before the switch moves.',
    ],
    sources: 'Sources: DCS-BIOS control list P-47D.json, the key names and cockpit files of DCS, the pictures in its manual.',
    drawingNote: 'Not to scale. Tags show the pin on its board.',
  },
  zones: [
    {
      id: 'left', name: 'Left side', title: 'LEFT SIDE  ·  seen from the seat', slot: 'P', forward: 'right',
      panels: [
        panel('msb', 'Main switch box', [24, 54], [5, 3], [
          knob('MSB_GUNSIGHT', 'Gunsight rheostat', [0, 0], { name: 'GUN SIGHT', text: 'rheostat' }), knob('MSB_COMPASS', 'Compass light rheostat', [1, 0], { name: 'COMPASS LIGHT', text: 'rheostat' }),
          knob('MSB_UV', 'Instrument light rheostat', [2, 0], { name: 'INSTR. LIGHT', text: 'rheostat' }), knob('MSB_BOOSTERPUMP', 'Fuel booster pump rheostat', [3, 0], { name: 'BOOSTER PUMP', text: 'rheostat' }),
          resetAll('cbreset', 'Reset all breakers', [4, 0], BREAKERS.map(b => b[0]), [1, 0], { red: true, note: 'Pushes all 20 circuit breakers back in, whichever has popped out. The real aircraft has no such button.' }),
          three('MSB_NAV1', 'Wing position lights', [0, 1], ['BRIGHT', 2], ['OFF', 1], ['DIM', 0], { name: 'WING LIGHTS' }), three('MSB_NAV2', 'Tail position light', [1, 1], ['BRIGHT', 2], ['OFF', 1], ['DIM', 0], { name: 'TAIL LIGHT' }),
          three('MSB_LANDING', 'Landing light', [2, 1], ['EXTEND', 2], ['OFF', 1], ['RETRACT', 0]),
          three('MSB_CPT_LIGHT', 'Cockpit light', [3, 1], ['ON', 2], ['OFF', 1], ['MOM.', 0], { spring: 'MOM.', assumed: 'DCS names the three positions, but not which number is which: 2 is taken as ON', bind: { 0: 'Main Switch Box › Cockpit Lighting MOMENTARY', 1: 'Main Switch Box › Cockpit Lighting OFF', 2: 'Main Switch Box › Cockpit Lighting ON' } }),
          tog('MSB_GENERATOR', 'Generator', [4, 1], ['ON', 1], ['OFF', 0]),
          three('MSB_TEST1', 'Gear warning and fuel level lamp test', [0, 2], ['GEAR', 2], ['OFF', 1], ['FUEL LVL', 0], { spring: true, name: 'LAMP TEST' }), three('MSB_TEST2', 'Oxygen and turbo lamp test', [1, 2], ['OXYGEN', 2], ['OFF', 1], ['TURBO', 0], { spring: true, name: 'LAMP TEST' }),
          tog('MSB_PITOT', 'Pitot heater', [2, 2], ['ON', 1], ['OFF', 0]), tog('MSB_DILUTE', 'Oil dilution', [3, 2], ['ON', 1], ['OFF', 0]),
        ]),
        panel('cb', 'Circuit breakers', [412, 54], [7, 3], BREAKERS.map(([id, label, bind], i) => cb(id, label, [i % 7, Math.floor(i / 7)], bind)), { slot: 'B', title: 'CIRCUIT BREAKERS · PUSH TO RESET' }),
        panel('wall', 'Flaps, gear, guns', [944, 54], [3, 3], [
          lever('FLAPS_LVR', 'Landing flap lever', [0, 0], [['UP', 0], ['OFF', 1], ['DOWN', 2]], { span: 2, rest: 1, name: 'FLAPS', knob: '#d8b52a' }),
          lever('GEAR_LVR', 'Landing gear lever', [1, 0], [['UP', 0], ['DOWN', 1]], { span: 2, name: 'GEAR', knob: RED }),
          three('GUNS_SW', 'Gun safety switch', [2, 0], ['CAMERA', 2], ['OFF', 1], ['GUNS', 0], { guard: 'GUNS_SW_C', name: 'GUNS' }),
          three('CANOPY_SW', 'Canopy switch', [2, 1], ['OPEN', 2], ['OFF', 1], ['CLOSE', 0], { spring: true, name: 'CANOPY', assumed: 'By the DCS key names 2 is OPEN; the DCS-BIOS list says the opposite' }),
          three('INTCOOL_FLP_SW', 'Intercooler shutter', [0, 2], ['OPEN', 2], ['OFF', 1], ['CLOSE', 0], { spring: true, name: 'INTERCOOLER' }), three('OILCOOL_FLP_SW', 'Oil cooler shutter', [1, 2], ['OPEN', 2], ['OFF', 1], ['CLOSE', 0], { spring: true, name: 'OIL COOLER' }),
          knob('LH_C5_CAP', 'Left UV lamp dimmer cap', [2, 2], { name: 'LEFT LAMP CAP' }),
        ]),
        panel('trim', 'Trim', [24, 424], [4, 2], [
          wheel('TRIM_WH_ELEVATOR', 'Elevator trim wheel', [0, 0], { cols: 2, span: 2, text: 'pointer angle', name: 'ELEVATOR TRIM' }),
          knob('TRIM_WH_RUDDER', 'Rudder trim knob', [2, 0], { cols: 2, r: 20, text: 'pointer angle', name: 'RUDDER TRIM' }), knob('TRIM_WH_AILERON', 'Aileron trim knob', [2, 1], { cols: 2, r: 20, text: 'pointer angle', name: 'AILERON TRIM' }),
        ]),
        panel('prop', 'Propeller and dive flaps', [24, 684], [4, 1], [
          rot('PROP_CONTR_SW', 'Propeller control', [0, 0], [[90, 'AUTO', 3], [150, 'DEC.', 1], [30, 'INC.', 2], [210, 'FIXED', 0]], { cols: 3, name: 'PROPELLER', r: 17, bind: { 0: 'Engine Controls › Propeller Control FIXED', 1: 'Engine Controls › Propeller Control DECREASE R.P.M.', 2: 'Engine Controls › Propeller Control INCREASE R.P.M.', 3: 'Engine Controls › Propeller Control AUTO', flip: undefined } }),
          tog('RECOV_FLAP_SW', 'Dive recovery flaps', [3, 0], ['UP', 0], ['DOWN', 1], { restUp: true, guard: 'RECOV_FLAP_SW_C', name: 'DIVE FLAPS' }),
        ]),
        panel('fuel', 'Fuel, air, hydraulics', [340, 424], [4, 3], [
          rot('MAIN_FUEL_SEL', 'Main fuel selector', [0, 0], [[90, 'MAIN', 0], [160, 'EXTERNAL', 1], [270, 'OFF', 2], [20, 'AUX', 3]], { cols: 2, name: 'FUEL', r: 18, tagDown: 30, dy: -4, bind: { 0: 'Fuel System › Main Fuel Selector Valve MAIN', 1: 'Fuel System › Main Fuel Selector Valve EXTERNAL', 2: 'Fuel System › Main Fuel Selector Valve OFF', 3: 'Fuel System › Main Fuel Selector Valve AUXILIARY' } }),
          rot('DROP_TANK_SEL', 'External tank selector', [2, 0], [[90, 'BELLY', 0], [160, 'LEFT', 1], [20, 'RIGHT', 2]], { cols: 2, name: 'EXTERNAL TANK', r: 18, bind: { 0: 'Fuel System › External Tanks Fuel Selector Valve BELLY', 1: 'Fuel System › External Tanks Fuel Selector Valve LEFT', 2: 'Fuel System › External Tanks Fuel Selector Valve RIGHT' } }),
          knob('CARBAIR', 'Carburettor air lever, cold to hot', [0, 1], { cols: 2, name: 'CARBURETTOR AIR', text: 'lever angle', bind: { axis: 'Axis Commands › Carburetor Air Heat (analog)' } }),
          tog('AIRFILTER', 'Air filter lever', [2, 1], ['FILTER', 1], ['RAM AIR', 0], { name: 'AIR FILTER' }),
          push('HYDR_HP', 'Hydraulic hand pump', [3, 1], { name: 'HAND PUMP', positions: [['pumped', 1], ['back', 0]], spring: true, note: 'A lever with a microswitch at one end: each stroke pumps once.' }),
          tog('TAIL_LOCK', 'Tail wheel lock lever', [0, 2], ['LOCKED', 1], ['FREE', 0], { name: 'TAIL WHEEL', bind: { axis: undefined } }),
        ]),
        panel('thr', 'Throttle quadrant', [656, 424], [7, 3], [
          axis('BOOST_LVR', 'Boost (turbo) lever', [0, 0], 'Axis Commands › Boost (analog)', { span: 3, knob: RED, name: 'BOOST' }), axis(null, 'Throttle', [1, 0], 'Axis Commands › Throttle (analog)', { id: 'throttle', span: 3, cols: 2, grip: true, knob: '#262626' }),
          axis('PROP_RPM_LVR', 'Propeller lever', [3, 0], 'Axis Commands › Engine (selected) RPM / Propeller Pitch - axis', { span: 3, name: 'PROP' }), axis('MIX_LVR', 'Mixture lever', [4, 0], 'Axis Commands › Mixture (analog)', { span: 3, knob: RED, name: 'MIXTURE' }),
          push('NOS_BTN', 'Water injection button', [5, 0], { name: 'WATER INJECTION', bind: { 1: 'Flight Control › Water Injection Button' } }), tog('NOS_LOCK_SW', 'Water injection button lock', [6, 0], ['LOCKED', 1], ['FREE', 0], { name: 'BUTTON LOCK', bind: { flip: 'Flight Control › Water Injection Button Lock (toggle)' } }),
          push('VHF_PTT_BTN', 'Radio transmit button', [5, 1], { name: 'TRANSMIT' }), mech('Throttle friction', [6, 1], 'A friction damper, nothing to wire.', { draw: 'knob', name: 'FRICTION', signals: ['THROTTLE_FRIC'] }),
          tog('BOOST_LOCK', 'Boost lever interconnect', [5, 2], ['LOCKED', 1], ['FREE', 0], { name: 'BOOST LINK' }), tog('PROP_LOCK', 'Propeller lever interconnect', [6, 2], ['LOCKED', 1], ['FREE', 0], { name: 'PROP LINK' }),
        ], { slot: 'Q' }),
      ],
      notes: [{ x: 656, y: 792, w: 520, lines: [{ text: 'QUAD: throttle, boost, propeller and mixture are joystick axes', board: 'Q' }, { text: 'Spare', spare: 'P' }] }],
    },
    {
      id: 'front', name: 'Front', title: 'FRONT  ·  instrument panel, gunsight, armament', slot: 'F',
      panels: [
        panel('k14', 'K-14 gunsight', [484, 48], [3, 1], [
          tog('RET_MASK_LVR', 'K-14 fixed reticle mask lever', [0, 0], ['MASKED', 1], ['SHOWN', 0], { name: 'FIXED RING', bind: { 0: 'K-14 gunsight › Gunsight fixed ring blanc lever FIXED RING', 1: 'K-14 gunsight › Gunsight fixed ring blanc lever NO RING' } }),
          knob('WING_SPAN_SEL', 'K-14 wingspan', [1, 0], { name: 'WINGSPAN', text: 'lever angle', bind: { axis: 'Axis Commands › K-14 Target span' } }), knob('TARGET_RANGE_SEL', 'K-14 range', [2, 0], { name: 'RANGE', bind: { axis: 'Axis Commands › K-14 Range to target' } }),
        ]),
        panel('ip', 'Instrument panel', [24, 200], [14, 4], [
          gauge('CLOCK', [0.1, 0]), turn('CLK_PINION', 'Clock knob', [0.1, 1], { pulled: 'CLK_PINION_PULL', name: 'CLOCK' }),
          lamp('GEAR_RD_L', 'Gear lamp, red (unsafe)', [1.2, 0], '#ff4a3d', { test: 'LAND_WARN_RD_T_BTN', name: 'GEAR UNSAFE' }), lamp('GEAR_GN_L', 'Gear lamp, green (down)', [1.2, 1], '#3fe060', { test: 'LAND_WARN_GN_T_BTN', name: 'GEAR DOWN' }),
          gauge('AMPS', [0.1, 2]), tog('BATTERY_SW', 'Battery', [0, 3], ['ON', 1], ['OFF', 0]),
          rot('MAGNETO_SEL', 'Ignition switch', [1.1, 3], [[165, 'OFF', 0], [120, 'L', 1], [60, 'R', 2], [15, 'BOTH', 3]], { cols: 1.4, name: 'IGNITION', r: 17, bind: { 1: 'Front Dash › Magneto Switch LEFT', 2: 'Front Dash › Magneto Switch RIGHT', 3: 'Front Dash › Magneto Switch BOTH' } }),
          gauge('AIRSPEED', [2.6, 0]), gauge('GYRO', [3.75, 0]), gauge('TURN', [4.9, 0]), gauge('ALTITUDE', [6.05, 0]), gauge('CLIMB', [2.6, 1]), gauge('COMPASS', [3.75, 1]), gauge('G', [4.9, 1]), gauge('SUCTION', [6.05, 1]),
          turn('DI', 'Directional gyro knob', [3.75, 2], { name: 'GYRO', bind: { axis: undefined } }), push('ACCEL_RESET', 'Accelerometer reset', [4.9, 2], { name: 'G RESET' }), turn('ALT_SET_PRESS', 'Altimeter setting knob', [6.05, 2], { name: 'ALTIMETER' }),
          gauge('MANIFOLD', [7.3, 0]), gauge('HORIZON', [8.45, 0]), gauge('RPM', [9.6, 0]), gauge('CARB AIR', [10.75, 0]), gauge('FUEL', [7.3, 1]), gauge('ENGINE', [8.45, 1]), gauge('CYL TEMP', [9.6, 1]), gauge('TURBO', [10.75, 1]), gauge('HYD PRESS', [11.9, 1]), gauge('WATER', [11.9, 0]),
          lamp('FUEL_LVL_WARN_L', 'Fuel level lamp', [7.3, 2], '#ffb21e', { test: 'FUEL_PRESS_T_BTN', name: 'FUEL LEVEL' }), push('AH_CAGE', 'Horizon cage knob', [8.3, 2], { name: 'HORIZON CAGE', positions: [['pulled (caged)', 1], ['in', 0]] }), knob('AH_PITCH_ADJUST', 'Horizon pitch knob', [9.3, 2], { name: 'HORIZON PITCH' }),
          lamp('TURB_OVER_SP_L', 'Turbine overspeed lamp', [10.6, 2], '#ffb21e', { test: 'TURB_OVER_SP_T_BTN', name: 'TURBO OVERSPEED' }), lamp('OXY_LOW_L', 'Oxygen low lamp', [11.9, 2], '#ff4a3d', { name: 'OXYGEN LOW' }),
          joy('Cowl flaps', [6.3, 3], [['OPEN (spring)', 'Front Dash › Cowl Flaps OPEN'], ['CLOSE (spring)', 'Front Dash › Cowl Flaps CLOSE']], { slot: 'Q', printed: [['OPEN'], ['OFF'], ['CLOSE']], positionsText: 'OPEN / OFF / CLOSE' }),
          knob('PRIMER_TURN', 'Primer pump, turn to unlock', [7.3, 3], { name: 'PRIMER TURN', bind: { inc: undefined, flip: undefined }, note: 'Turned out it is unlocked, and only then can it be pumped.' }), push('PRIMER_PULL', 'Primer pump', [8.3, 3], { name: 'PRIMER PUMP', positions: [['pulled', 1], ['in', 0]] }),
          three('STARTER_SW', 'Starter switch', [9.3, 3], ['ENGAGE', 2], ['OFF', 1], ['ENERGIZE', 0], { spring: true, name: 'STARTER' }),
          tog('DEFROSTER_KNB', 'Defroster knob', [10.6, 3], ['ON', 1], ['OFF', 0], { name: 'DEFROSTER' }), tog('COCKPIT_VENT_KNB', 'Cockpit ventilation', [11.9, 3], ['OPEN', 1], ['CLOSED', 0], { name: 'VENTILATION' }),
        ], { style: 'instrument', cw: 81, rh: 106 }),
        panel('jett', 'Jettison and park brake', [24, 658], [4, 1], [
          pull('JETT_STORES_L', 'Jettison left stores', [0, 0], { name: 'LEFT' }), pull('JETT_STORES_R', 'Jettison right stores', [1, 0], { name: 'RIGHT' }), pull('JETT_STORES_B', 'Jettison belly stores', [2, 0], { name: 'BELLY' }), pull('PARK_BRAKE', 'Parking brake handle', [3, 0], { name: 'PARK BRAKE' }),
        ]),
        panel('arm', 'Bomb arming', [340, 658], [5, 1], [
          tog('ARM_L_HAND', 'Left arming handle', [0, 0], ['ARM', 1], ['SAFE', 0], { name: 'LEFT' }), tog('ARM_B_HAND', 'Belly arming handle', [1, 0], ['ARM', 1], ['SAFE', 0], { name: 'BELLY' }), tog('ARM_R_HAND', 'Right arming handle', [2, 0], ['ARM', 1], ['SAFE', 0], { name: 'RIGHT' }),
          tog('OAP_READY_SW', 'Weapon ready switch', [3, 0], ['READY', 1], ['OFF', 0], { guard: 'OAP_READY_SW_C', name: 'WEAPONS' }), tog('OAP_SEL_SW', 'Rocket selector', [4, 0], ['ROCKETS', 1], ['OFF', 0], { name: 'SELECTOR' }),
        ]),
        panel('rockets', 'Rockets', [728, 658], [5, 1], [
          rot('RKT_REL_MODE', 'Rocket release control', [0, 0], [[90, 'OFF', 0], [160, 'SINGLE', 1], [20, 'AUTO', 2]], { cols: 2, name: 'RELEASE', r: 18, bind: { 0: 'Weapons › Rockets Release OFF', 1: 'Weapons › Rockets Release SINGLE', 2: 'Weapons › Rockets Release AUTO' } }),
          tog('RKT_DELAY_SW', 'Rocket delay', [2, 0], ['DELAY', 1], ['INSTANT', 0], { name: 'FUZE' }), tog('RKT_SALVO_SIZE_SEL', 'Rocket salvo size', [3, 0], ['SINGLE', 1], ['DUAL', 0], { name: 'SALVO' }),
          three('RKT_COUNT_CONTR', 'Rocket counter', [4, 0], ['UP', 2], ['', 1], ['DOWN', 0], { spring: true, name: 'COUNTER', bind: { 0: 'Weapons › Rockets Counter (previous selection)', 2: 'Weapons › Rockets Counter (next selection)', flip: undefined } }),
        ]),
        panel('stick', 'Control stick', [24, 810], [3, 1], [push('STICK_MG_TRIGGER', 'Gun trigger', [0, 0], { name: 'GUNS' }), push('STICK_SEC_TRIGGER', 'Bomb and rocket button', [1, 0], { cols: 2, name: 'BOMBS, ROCKETS' })], { style: 'floor' }),
      ],
      notes: [{ x: 340, y: 816, w: 440, lines: [{ text: 'Cowl flaps go to QUAD: DCS-BIOS can only open them', contact: 'cowl_flaps#0' }, { text: 'Spare', spare: 'F' }] }],
    },
    {
      id: 'right', name: 'Right side', title: 'RIGHT SIDE  ·  seen from the seat', slot: 'S', forward: 'left',
      panels: [
        panel('oxygen', 'Oxygen', [24, 54], [3, 1], [
          joy('Oxygen diluter lever', [0, 0], [['100 %', 'Systems › Oxygen regulator Diluter lever Auto-Mix On-Off']], { slot: 'Q', flips: true, printed: [['100 %'], ['NORMAL']], name: 'DILUTER', positionsText: '100 % / NORMAL' }),
          joy('Oxygen emergency valve', [2, 0], [['open', 'Systems › Oxygen regulator Emergency By-Pass Valve']], { slot: 'Q', flips: true, draw: 'knob', red: true, name: 'EMERGENCY' }),
        ]),
        panel('iff', 'Secret radio detonator', [24, 206], [3, 1], [
          joy('Detonator button, left', [0, 0], [['pressed', 'Secret Radio and IFF › Secret Radio Detonator Left Button']], { slot: 'Q', draw: 'push', red: true, name: 'LEFT' }), joy('Detonator button, right', [2, 0], [['pressed', 'Secret Radio and IFF › Secret Radio Detonator Right Button']], { slot: 'Q', draw: 'push', red: true, name: 'RIGHT' }),
        ]),
        panel('rec', 'Recognition lights', [268, 54], [6, 1], [
          three('RLB_WHITE', 'White recognition light', [0, 0], ['STEADY', 2], ['OFF', 1], ['KEY', 0], light('RLB_WHITE', 'White')), three('RLB_RED', 'Red recognition light', [1, 0], ['STEADY', 2], ['OFF', 1], ['KEY', 0], light('RLB_RED', 'Red')),
          three('RLB_GREEN', 'Green recognition light', [2, 0], ['STEADY', 2], ['OFF', 1], ['KEY', 0], light('RLB_GREEN', 'Green')), three('RLB_YELLOW', 'Amber recognition light', [3, 0], ['STEADY', 2], ['OFF', 1], ['KEY', 0], light('RLB_YELLOW', 'Amber')),
          push('RLB_KEY', 'Recognition light key', [4, 0], { name: 'KEY' }), lamp('RECOC_L_KEY_L', 'Recognition light key lamp', [5, 0], '#ffb21e', { name: 'KEY LAMP' }),
        ]),
        panel('canopy', 'Canopy and lamp', [268, 206], [6, 1], [
          tog('HATCH_KNB', 'Canopy hatch knobs', [0, 0], ['OPEN', 1], ['CLOSED', 0], { cols: 2, name: 'CANOPY KNOBS', assumed: 'DCS doesn\'t name the positions: 1 is taken as OPEN' }), pull('CANOPY_JETT_SW', 'Canopy jettison handle', [2, 0], { cols: 2, name: 'JETTISON CANOPY' }),
          knob('RH_C5_CAP', 'Right UV lamp dimmer cap', [5, 0], { name: 'RIGHT LAMP CAP', bind: { axis: 'Axis Commands › Instrument UV Right Light (analog)' } }),
        ]),
        vhfBox('vhf', [728, 54], { tx: 'VHF_RADIO_TX_L', bind: Object.fromEntries(['A', 'B', 'C', 'D'].map(c => [c, `VHF Radio › Radio Channel ${c}`])), more: [knob('RCTRL_VOL', 'VHF volume', [4, 1], { name: 'VOLUME', bind: { axis: 'Axis Commands › Radio Volume (analog)' } })] }),
        panel('detrola', 'Detrola range receiver', [24, 358], [3, 1], [
          dead('Detrola tuning', [0, 0], { draw: 'knob', name: 'TUNING', signals: ['DETROLA_FREQU_SEL'] }), dead('Detrola volume', [2, 0], { draw: 'knob', name: 'VOLUME', signals: ['DETROLA_VOL'] }),
        ], { style: 'dummy' }),
      ],
      notes: [{ x: 268, y: 366, w: 460, lines: [{ text: 'Oxygen and detonators go to QUAD: DCS-BIOS can\'t move them', contact: 'oxygen_diluter_lever#0' }, { text: 'Spare', spare: 'S' }, { text: 'Spare', spare: 'Q' }] }],
    },
  ],
};
