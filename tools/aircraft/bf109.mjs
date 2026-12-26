// Bf 109 K-4: panels after the numbered pictures in the DCS manual, roughly and not to scale.
// Nobody here has the module: names from DCS-BIOS, numbers from the order of DCS's own position names and from the community key bindings (docs/facts.md).
import { axis, gauge, knob, lamp, mech, panel, pull, push, rot, three, tog, turn } from '../aircraft.mjs';

const TURNS = 'DCS-BIOS always sends +1, but the community key bindings use -1 for flaps down and nose up: check which way it turns';
const ORDER = 'The order is the one Eagle Dynamics lists the positions in; that 0 is the first is concluded, not seen';
const cb = (id, label, name, at, o = {}) => tog(`${id}_ON_OFF`, label, at, ['ON', 1], ['OFF', 0], { name, assumed: '1 is taken as ON; on the Corsair it is the other way round', ...o });
export const aircraft = {
  id: 'bf-109k-4', module: 'Bf-109K-4', order: 4.5, name: 'Bf 109 K-4', shortName: 'Bf 109 K-4',
  skip: {
    GOV_ON_OFF: 'the same switch as GOV_AUTO_SWITCH, read from the wrong place',
    ...Object.fromEntries(['GEN', 'PIT_HEAT', 'NAV_LIGHTS', 'UV_LIGHTS', 'WNG_DRP', 'IGN', 'BAT', 'RADIO', 'IFF', 'FUEL'].flatMap(b => [`${b}_ON`, `${b}_OFF`]).map(s => [s, 'one button of a breaker that has one switch here'])),
  },
  slots: [
    { id: 'P', name: 'PORT', where: 'Left side: wheels, fuel pumps, handles', color: '#d8392d', ink: '#ffffff' },
    { id: 'Q', name: 'QUAD', where: 'Throttle and wheel brakes, a small board that is a game controller', color: '#7c55d4', ink: '#ffffff' },
    { id: 'F', name: 'FRONT', where: 'Instrument panel, gunsight, bomb panel, stick', color: '#2c6fdb', ink: '#ffffff' },
    { id: 'S', name: 'STBD', where: 'Right side: breakers, radiators, oxygen, radio', color: '#16a34a', ink: '#ffffff' },
  ],
  lights: [],
  texts: {
    intro: 'Laid out after the DCS manual. Not tried in DCS yet: this cockpit was made without the module.',
    unwired: 'Everything DCS-BIOS offers for the Bf 109 has a pin above. These need none, or do nothing in DCS.',
    rules: [
      '**The rest position has no contact:** the lower position of a two-way switch, the middle one of a three-way switch, ZU on the fuel pumps, AUTO on the radiators.',
      '**The throttle is a USB game-controller axis** on the QUAD board: DCS-BIOS has no throttle for this aircraft. The wheel brakes are axes too where the board can.',
      '**Flap and trim wheels are buttons in DCS-BIOS:** it turns the wheel while a button is held. Two buttons or a sprung (ON)-OFF-(ON) switch each.',
      '**Breakers have one switch each.** In the aircraft they are a black ON and a red OFF button; a switch keeps the pin count down and always shows where it stands.',
      '**Covers get a reed switch**, so DCS sees the cover open before the button is pressed.',
    ],
    sources: 'Sources: DCS-BIOS control list Bf-109K-4.json, position names given by Eagle Dynamics on its forum, community key bindings, the pictures and text of the DCS manual.',
    drawingNote: 'Not to scale. Tags show the pin on its board.',
  },
  zones: [
    {
      id: 'left', name: 'Left side', title: 'LEFT SIDE  ·  seen from the seat', slot: 'P', forward: 'right',
      panels: [
        panel('wheels', 'Flap and trim wheels', [24, 54], [4, 2], [
          mech('Flap handwheel', [0, 0], 'DCS-BIOS can only hold it up or down, so the two buttons below do the work.', { draw: 'crank', cols: 2, r: 30, name: 'FLAPS' }),
          mech('Stabilizer trim handwheel', [2, 0], 'DCS-BIOS can only hold it up or down, so the two buttons below do the work.', { draw: 'crank', cols: 2, r: 30, name: 'STABILIZER' }),
          push('FLAPS_RETRACT', 'Flaps up', [0, 1], { assumed: TURNS }), push('FLAPS_EXTEND', 'Flaps down', [1, 1], { assumed: TURNS }),
          push('TRIM_WHEEL_UP', 'Trim nose up', [2, 1], { assumed: TURNS }), push('TRIM_WHEEL_DOWN', 'Trim nose down', [3, 1], { assumed: TURNS }),
        ]),
        panel('wall', 'Left wall', [340, 54], [6, 2], [
          tog('FUEL_MW_VALVE', 'MW / fuel selector handle', [0, 0], ['MW', 1], ['FUEL', 0], { name: 'MW / FUEL' }),
          tog('TAIL_LOCK', 'Tail wheel lock handle', [1, 0], ['LOCKED', 1], ['FREE', 0], { name: 'TAIL WHEEL' }),
          tog('CANOPY_OPEN', 'Canopy handle', [2, 0], ['CLOSED', 1], ['OPEN', 0], { name: 'CANOPY', assumed: 'DCS-BIOS doesn\'t name the positions: 1 is taken as CLOSED, as in the community key bindings' }),
          pull('L_RADIATOR_OFF', 'Left radiator cut-off handle', [3, 0], { name: 'LEFT RADIATOR OFF' }),
          tog('COCKPIT_VENT_L', 'Left cockpit vent', [4, 0], ['OPEN', 1], ['CLOSED', 0], { name: 'VENT', assumed: 'Nobody names the positions: 1 is taken as OPEN' }),
          knob('L_UV_BRIGHT', 'Left UV lamp dimmer', [5, 0], { name: 'UV LAMP' }),
          push('FUEL_PRIMER_PUMP', 'Fuel priming pump', [0, 1], { name: 'PRIMER PUMP', positions: [['pumped', 1], ['back', 0]], spring: true, note: 'A handle with a microswitch at one end: each stroke pumps once.' }),
          pull('COLD_START', 'Cold weather start handle', [1, 1], { name: 'COLD START', note: 'The manual says it does nothing in DCS yet.' }),
          pull('ORD_EMG_DUMP', 'Bomb and tank emergency release', [2, 1], { cols: 2, name: 'EMERGENCY RELEASE' }),
          mech('Map case', [4, 1], 'For looks.', { draw: 'plate', cols: 2, w: 90, h: 34 }),
        ]),
        panel('pumps', 'Fuel pumps', [24, 320], [4, 1], [
          rot('BOOSTER_PUMPS', 'Fuel pump selector', [0, 0], [[205, 'ZU', 0], [150, 'P1', 1], [30, 'P2', 2], [335, 'P1+P2', 3]], { cols: 3, name: 'FUEL PUMPS', r: 18, note: 'The angles are not to be trusted, the order is.' }),
          pull('ENGINE_STOP', 'Engine stop handle', [3, 0], { name: 'ENGINE STOP' }),
        ]),
        panel('thr', 'Throttle', [812, 54], [4, 3], [
          axis(null, 'Throttle', [0, 0], null, { id: 'throttle', span: 3, cols: 2, grip: true, knob: '#262626' }),
          three('DEC_RPM', 'Propeller pitch rocker', [2, 0], ['HIGHER', 2], ['', 1], ['LOWER', 0], { spring: true, name: 'RPM', note: 'On the throttle. It works while the governor is on MANUAL.' }),
          push('MIC_ON', 'Radio transmit button', [3, 0], { name: 'TRANSMIT' }),
          tog('GOV_AUTO_SWITCH', 'Governor switch', [2, 1], ['MANUAL', 0], ['AUTO', 1], { name: 'GOVERNOR' }),
        ], { slot: 'Q' }),
        panel('pedals', 'Rudder pedals', [340, 320], [2, 2], [
          axis('LH_WHEELBRAKE', 'Left wheel brake', [0, 0], null, { span: 2, name: 'LEFT BRAKE' }), axis('RH_WHEELBRAKE', 'Right wheel brake', [1, 0], null, { span: 2, name: 'RIGHT BRAKE' }),
        ], { slot: 'Q' }),
      ],
      notes: [{ x: 540, y: 440, w: 520, lines: [{ text: 'QUAD: throttle and wheel brakes are joystick axes', board: 'Q' }, { text: 'Spare', spare: 'P' }, { text: 'Spare', spare: 'Q' }] }],
    },
    {
      id: 'front', name: 'Front', title: 'FRONT  ·  instrument panel, gunsight, bomb panel, stick', slot: 'F',
      panels: [
        panel('revi', 'Revi 16B gunsight', [484, 48], [3, 1], [
          knob('SIGHT_BRIGHT', 'Gunsight brightness', [0, 0], { name: 'BRIGHTNESS' }),
          tog('SIGHT_SCREEN', 'Gunsight smoked screen', [1, 0], ['UP', 1], ['DOWN', 0], { name: 'SCREEN' }),
          tog('SIGHT_FOLD', 'Gunsight fold', [2, 0], ['FOLDED', 1], ['UPRIGHT', 0], { name: 'FOLD' }),
        ]),
        panel('ip', 'Instrument panel', [24, 200], [14, 4], [
          turn('SZKK3_AMMO_LEFT', 'Left ammunition counter setting', [0, 0], { name: 'LEFT ROUNDS' }), tog('SZKK3_CTRL_ON_OFF', 'Master weapons switch', [1, 0], ['ON', 1], ['OFF', 0], { name: 'WEAPONS' }), turn('SZKK3_AMMO_RIGHT', 'Right ammunition counter setting', [2, 0], { name: 'RIGHT ROUNDS' }),
          lamp('LEFTWING_MG151_CONTROL_LAMP', 'Left wing MG 151 lamp', [3.1, 0], '#ffd21e', { name: 'MG 151 L' }),
          gauge('HORIZON', [4.3, 0]), gauge('COMPASS', [5.4, 0]), gauge('BOOST', [6.5, 0]), gauge('RPM', [7.6, 0]), gauge('CLOCK', [8.7, 0]),
          lamp('RIGHTWING_MG151_CONTROL_LAMP', 'Right wing MG 151 lamp', [9.8, 0], '#ffd21e', { name: 'MG 151 R' }), gauge('PRESSURES', [10.9, 0]), gauge('COOLANT', [12.1, 0]),
          tog('KILL_SWITCH', 'Electrical kill switch', [0, 1], ['CUT', 1], ['NORMAL', 0], { name: 'KILL SWITCH', assumed: 'Nobody names the positions: 1 is taken as power cut' }),
          push('STARTER_HNDL', 'Starter switch', [1, 1], { guard: 'STARTER_HNDL_CVR', name: 'STARTER' }),
          lamp('LANDINGGEARGREENLIGHTLEFT', 'Left gear lamp, green (down)', [1.9, 1], '#3fe060', { name: 'LEFT' }), lamp('LANDINGGEARREDLIGHT', 'Gear lamp, red (up)', [2.6, 1], '#ff4a3d', { name: 'UP' }), lamp('LANDINGGEARGREENLIGHTRIGHT', 'Right gear lamp, green (down)', [3.3, 1], '#3fe060', { name: 'RIGHT' }),
          gauge('AIRSPEED', [4.3, 1]), gauge('ALTITUDE', [5.4, 1]), gauge('CLIMB', [6.5, 1]), gauge('PITCH', [7.6, 1]), gauge('FUEL', [8.7, 1]), gauge('OIL TEMP', [9.8, 1]), gauge('MW PRESS', [10.9, 1]), gauge('AFN 2', [12.1, 1]),
          rot('MAGNETOS', 'Ignition selector', [0, 2], [[205, '0', 0], [150, 'M1', 1], [30, 'M2', 2], [335, 'M1+2', 3]], { cols: 2, name: 'IGNITION', r: 17 }),
          push('LG_UP', 'Landing gear UP button (Ein)', [2.1, 2], { guard: 'LG_COVER', name: 'GEAR UP', note: 'Build the two as a latching pair, where pressing one lets the other out. Whether a short press is enough in DCS is not checked.' }),
          push('LG_DOWN', 'Landing gear DOWN button (Aus)', [3.1, 2], { name: 'GEAR DOWN', note: 'Under the same cover as the UP button in DCS-BIOS, so one reed switch is enough.' }),
          knob('HORIZON_CAGE', 'Horizon cage', [4.3, 2], { name: 'HORIZON CAGE' }), turn('COURSE_SET', 'Compass course setting', [5.4, 2], { name: 'COURSE' }), turn('ALT_PRESS_SET', 'Altimeter setting knob', [6.5, 2], { name: 'ALTIMETER' }),
          turn('CLOCK_SET', 'Clock knob', [7.6, 2], { name: 'CLOCK' }), turn('CLOCK_SCALE', 'Clock scale ring', [8.7, 2], { name: 'CLOCK RING' }), tog('CLOCK_TIME_LEVER', 'Clock setting lever', [9.8, 2], ['ADJUST', 1], ['WIND', 0], { name: 'CLOCK LEVER' }),
          push('CLOCK_TIMER', 'Stopwatch button', [10.9, 2], { name: 'STOPWATCH' }), lamp('FUEL_RESERVE_LAMP', 'Fuel warning lamp', [11.9, 2], '#ff4a3d', { name: 'FUEL LOW' }), lamp('AFN2_SIGNAL_LAMP', 'AFN 2 marker lamp', [12.9, 2], '#ffffff', { name: 'AFN 2' }),
          tog('MK108_R21', 'MK 108 / rockets switch', [0, 3], ['ROCKETS', 1], ['MK 108', 0], { name: 'B1 FIRES' }), tog('MW50_BOOST', 'MW 50 switch', [1, 3], ['ON', 1], ['OFF', 0], { name: 'MW 50' }), tog('WNG_CANNONS_ON_OFF', 'Wing cannons switch', [2, 3], ['ON', 1], ['OFF', 0], { name: 'WING CANNONS' }),
          pull('LG_EMG_RLS', 'Landing gear emergency release', [4.3, 3], { name: 'GEAR EMERGENCY' }), pull('JETTISON_CANOPY', 'Canopy jettison handle', [5.7, 3], { name: 'JETTISON CANOPY' }),
        ], { style: 'instrument', cw: 81, rh: 106 }),
        panel('bombs', 'Bomb panel', [24, 658], [8, 1], [
          lamp('BOMB_SBY_L', 'Bomb ready lamp', [0, 0], '#ff4a3d', { name: 'READY' }), ...[1, 2, 3, 4].map(n => lamp(`BOMB_${n}_L`, `Bomb lamp ${n}`, [n, 0], '#ffffff', { name: `BOMB ${n}` })),
          rot('FUSING_SEL', 'Bomb fusing selector', [5, 0], [[90, 'AUS', 2], [180, 'STURZ OV', 0], [140, 'STURZ MV', 1], [40, 'WAAG. MV', 3], [0, 'WAAG. OV', 4]], { cols: 3, name: 'FUSING', r: 17, assumed: ORDER, note: 'STURZ is dive, WAAGERECHT level; OV without delay, MV with delay.' }),
        ]),
        panel('stick', 'Control stick', [640, 658], [6, 1], [
          tog('TRG_SAFETY', 'Trigger safety cover', [0, 0], ['OPEN', 1], ['SAFE', 0], { name: 'SAFETY', assumed: 'The community key bindings call 1 "safety off": 1 is taken as free to fire' }),
          push('MG_TRIGGER', 'Machine gun button (A)', [1, 0], { name: 'A M. GUNS' }), push('CANNON_TRIGGER', 'Cannon and rocket button (B1)', [2, 0], { name: 'B1 CANNON' }), push('BOMB_RLS', 'Bomb button (B2)', [3, 0], { name: 'B2 BOMBS' }),
          push('MK108_CHARGE', 'MK 108 charging button (D)', [4, 0], { name: 'D CHARGE' }), push('GUN_CAM_TRG', 'Gun camera button (T)', [5, 0], { name: 'T CAMERA' }),
        ], { style: 'floor' }),
      ],
      notes: [{ x: 24, y: 816, w: 440, lines: [{ text: 'Spare', spare: 'F' }] }],
    },
    {
      id: 'right', name: 'Right side', title: 'RIGHT SIDE  ·  seen from the seat', slot: 'S', forward: 'left',
      panels: [
        panel('breakers', 'Circuit breakers', [24, 54], [5, 2], [
          cb('GEN', 'Generator breaker', 'GENERATOR', [0, 0]), cb('PIT_HEAT', 'Pitot and windscreen heating breaker', 'PITOT HEAT', [1, 0]), cb('NAV_LIGHTS', 'Navigation lights breaker', 'NAV LIGHTS', [2, 0]), cb('UV_LIGHTS', 'UV lights breaker', 'UV LIGHTS', [3, 0]), cb('WNG_DRP', 'Bomb and tank breaker', 'BOMBS, TANK', [4, 0]),
          cb('IGN', 'Ignition breaker', 'IGNITION', [0, 1], { id: 'cb_ign' }), cb('BAT', 'Battery breaker', 'BATTERY', [1, 1]), cb('RADIO', 'Radio breaker', 'RADIO', [2, 1]), cb('IFF', 'IFF breaker', 'IFF', [3, 1]), cb('FUEL', 'Fuel pump breaker', 'FUEL PUMP', [4, 1]),
        ]),
        panel('systems', 'Radiators, oxygen', [412, 54], [6, 2], [
          rot('RADIATOR_MODE', 'Radiator selector', [0, 0], [[90, 'AUTO', 2], [180, 'ZU', 1], [0, 'AUF', 3], [270, 'FIXED', 0]], { cols: 3, name: 'RADIATORS', r: 18, assumed: ORDER, tagDown: 30, dy: -4, note: 'An old DCS bug had ZU and AUF swapped; reported as fixed.' }),
          pull('R_RADIATOR_OFF', 'Right radiator cut-off handle', [3, 0], { name: 'RIGHT RADIATOR OFF' }), pull('FUEL_JETTISON', 'MW / fuel jettison handle', [4, 0], { name: 'DUMP MW / FUEL' }), tog('COCKPIT_VENT_R', 'Right cockpit vent', [5, 0], ['OPEN', 1], ['CLOSED', 0], { name: 'VENT', assumed: 'Nobody names the positions: 1 is taken as OPEN' }),
          tog('OXYGEN_VALVE', 'Oxygen valve', [0, 1], ['OPEN', 1], ['CLOSED', 0], { name: 'OXYGEN' }), push('OXY_BYPASS', 'Oxygen shower button', [1, 1], { name: 'O2 SHOWER' }),
          gauge('O2 FLOW', [2.1, 1]), gauge('O2 PRESS', [3.4, 1]), knob('R_UV_BRIGHT', 'Right UV lamp dimmer', [5, 1], { name: 'UV LAMP' }),
        ]),
        panel('radio', 'FuG 16 ZY and FuG 25a', [24, 320], [7, 1], [
          rot('RADIO_MODE', 'Radio frequency selector', [0, 0], [[150, 'I', 0], [110, 'II', 1], [70, '△', 2], [30, '□', 3]], { cols: 2, name: 'FREQUENCY', r: 17, assumed: ORDER, tagDown: 18 }),
          turn('FUG16_TUNING', 'Radio fine tuning', [2, 0], { name: 'FINE TUNING' }), turn('FUG16_VOLUME', 'Radio volume', [3, 0], { name: 'VOLUME' }), tog('FT_ZF_SWITCH', 'Homing switch', [4, 0], ['FT', 1], ['Y ZF', 0], { name: 'HOMING' }),
          tog('FUG25_MODE', 'IFF code switch', [5, 0], ['2', 1], ['1', 0], { name: 'IFF CODE' }), push('FUG25_TEST', 'IFF test button', [6, 0], { name: 'IFF TEST' }),
          mech('Radio frequencies', [0, 0], 'The four frequencies are set in the DCS mission editor.', { draw: 'none', signals: ['VHF_RADIO'] }),
        ]),
        panel('flare', 'Flare pistol', [560, 320], [5, 1], [
          push('FLARE_GUN', 'Flare pistol trigger', [0, 0], { name: 'TRIGGER' }), ...[['GN', 'green'], ['RD', 'red'], ['WH', 'white'], ['YE', 'yellow']].map(([s, c], i) => push(`FLARE_GUN_${s}`, `Fire a ${c} flare`, [i + 1, 0], { name: c.toUpperCase() })),
        ]),
      ],
      notes: [{ x: 24, y: 476, w: 440, lines: [{ text: 'Spare', spare: 'S' }] }],
    },
  ],
};
