// Spitfire LF Mk IX: where everything stands follows the pictures in the DCS manual, roughly and not to scale.
import { axis, dead, gauge, joy, knob, lamp, lever, mech, panel, pull, push, rot, three, tog, turn, vhfBox, wheel } from '../aircraft.mjs';

const RED = '#c9302c';
export const aircraft = {
  id: 'spitfirelfmkix', module: 'SpitfireLFMkIX', order: 2, name: 'Spitfire LF Mk IX', shortName: 'Spitfire IX',
  skip: { OXY_VALVE: 'the cockpit does not react to it' },
  slots: [
    { id: 'P', name: 'PORT', where: 'Left side: radio, trims, engine switches', color: '#d8392d', ink: '#ffffff' },
    { id: 'Q', name: 'QUAD', where: 'Throttle quadrant, a small board that is a game controller', color: '#7c55d4', ink: '#ffffff' },
    { id: 'F', name: 'FRONT', where: 'Instrument panel, gunsight, fuel cocks, stick', color: '#2c6fdb', ink: '#ffffff' },
    { id: 'S', name: 'STBD', where: 'Right side: undercarriage, signal lamps, IFF, canopy', color: '#16a34a', ink: '#ffffff' },
  ],
  lights: [['PITLITE_LH', 'F', 'Port floodlight, set by its dimmer'], ['PITLITE_RH', 'F', 'Starboard floodlight, set by its dimmer']],
  texts: {
    intro: 'Laid out after the DCS cockpit. Every switch that DCS simulates is here.',
    unwired: 'Everything DCS-BIOS offers for the Spitfire has a pin above. These need none, or do nothing in DCS.',
    rules: [
      '**The rest position has no contact:** the lower position of a two-way switch, the middle one of a three-way switch, undercarriage DOWN, VHF OFF.',
      '**Axes you fly with are USB game-controller axes** on the QUAD board (throttle, propeller). DCS-BIOS has no throttle for this aircraft, so the throttle needs a board that can be a game controller.',
      '**The oxygen valve is wired to QUAD too:** DCS-BIOS lists it but the cockpit doesn\'t react to it, so it is a game controller button.',
      '**Trims read the pointer:** a sensor or pot on the indicator. DCS takes the position as it is.',
      '**Covers get a reed switch**, so DCS sees the cover open before the button is pressed.',
    ],
    sources: 'Sources: DCS-BIOS control list SpitfireLFMkIX.json, the key names and cockpit files of DCS, the pictures in its manual.',
    drawingNote: 'Not to scale. Tags show the pin on its board.',
  },
  zones: [
    {
      id: 'left', name: 'Left side', title: 'LEFT SIDE  ·  seen from the seat', slot: 'P', forward: 'right',
      panels: [
        panel('door', 'Side door', [24, 54], [2, 2], [
          tog('SIDE_DOOR', 'Side door', [0.5, 0], ['OPEN', 1], ['CLOSED', 0]),
          mech('Crowbar', [0.5, 1], 'Clipped to the door. For looks.', { draw: 'plate', w: 80, h: 14 }),
        ]),
        panel('test', 'Engine tests and switches', [196, 54], [4, 2], [
          push('DILUTER', 'Oil dilution', [0, 0], { guard: 'DILUTER_COVER' }),
          push('MS_TEST', 'Supercharger test', [1, 0], { guard: 'MS_TEST_COVER' }),
          push('RAD_TEST', 'Radiator flap test', [2, 0], { guard: 'RAD_TEST_COVER' }),
          tog('RADIATOR', 'Radiator flaps', [3, 0], ['OPEN', 1], ['AUTO', 0]),
          tog('PITOT', 'Pressure head heater', [0, 1], ['ON', 1], ['OFF', 0], { name: 'PITOT HEAT' }),
          tog('FUEL_PUMP', 'Electric fuel pump', [1, 1], ['ON', 1], ['OFF', 0], { name: 'FUEL PUMP' }),
          dead('Camera master switch', [2, 1], { printed: [['ON'], ['OFF']], name: 'CAMERA MASTER' }),
          tog('CARB_AIR', 'Carburettor air intake filter', [3, 1], ['FILTER', 1], ['NORMAL', 0], { name: 'AIR INTAKE' }),
        ]),
        vhfBox('vhf', [512, 54], { bind: { C: 'VHF Radio › Radio Channel C', D: 'VHF Radio › Radio Channel D', A: 'VHF Radio › Radio Channel A', B: 'VHF Radio › Radio Channel B' } }),
        panel('trim', 'Trim', [24, 312], [4, 2], [
          wheel('TRIM_WHEEL', 'Elevator trim wheel', [0, 0], { cols: 2, span: 2, text: 'pointer angle', name: 'ELEVATOR TRIM' }),
          knob('RTRIM_WHEEL', 'Rudder trim knob', [2, 0], { cols: 2, span: 2, r: 26, text: 'pointer angle', name: 'RUDDER TRIM' }),
        ]),
        panel('thr', 'Throttle quadrant', [340, 312], [5, 3], [
          lever('MIX', 'Mixture lever', [0, 0], [['RUN', 1], ['CUT-OFF', 0]], { span: 3, knob: RED, name: 'MIXTURE' }),
          axis('PROP', 'Propeller lever', [1, 0], 'Axis Commands › Engine RPM (analog)', { span: 3, name: 'PROPELLER' }),
          axis(null, 'Throttle', [2, 0], 'Axis Commands › Throttle (analog)', { id: 'throttle', span: 3, cols: 2, grip: true, knob: '#262626' }),
          push('BUTTON_BOMB', 'Bomb release button', [4, 0], { name: 'BOMB RELEASE' }),
          mech('Throttle friction', [4, 1], 'A friction damper, nothing to wire.', { draw: 'knob', name: 'FRICTION' }),
          joy('Oxygen supply valve', [4, 2], [['open', 'Systems › Oxygen Valve - open']], { draw: 'knob', name: 'OXYGEN VALVE', restBind: 'Systems › Oxygen Valve - close', positionsText: 'OPEN / CLOSED', note: 'It stands on the oxygen regulator; drawn here because this board can reach it.' }),
        ], { slot: 'Q' }),
      ],
      notes: [{ x: 740, y: 330, w: 430, lines: [{ text: 'QUAD: throttle and propeller are joystick axes', board: 'Q' }, { text: 'Spare', spare: 'P' }, { text: 'Spare', spare: 'Q' }] }],
    },
    {
      id: 'front', name: 'Front', title: 'FRONT  ·  instrument panel, gunsight, stick', slot: 'F',
      panels: [
        panel('sight', 'Gyro gunsight', [406, 48], [5, 1], [
          knob('GUNSIGHT_RANGE', 'Gunsight range', [0, 0], { name: 'RANGE' }),
          knob('GUNSIGHT_BASE', 'Gunsight wingspan (base)', [1, 0], { name: 'BASE' }),
          tog('GUNSIGHT_TINT', 'Gunsight tint screen', [2, 0], ['UP', 1], ['DOWN', 0], { name: 'TINT' }),
          tog('GUNSIGHT_SWITCH', 'Gunsight master switch', [3, 0], ['ON', 1], ['OFF', 0], { name: 'MASTER' }),
          knob('GUNSIGHT_DIMMER', 'Gunsight dimmer', [4, 0], { name: 'DIMMER' }),
        ]),
        panel('ip', 'Instrument panel', [24, 200], [14, 4], [
          lever('FLAPS', 'Flap lever', [0, 0], [['UP', 0], ['DOWN', 1]], { span: 2, rest: 0, name: 'FLAPS' }),
          tog('NAV_LIGHTS', 'Navigation lights', [1, 0], ['ON', 1], ['OFF', 0], { name: 'NAV LIGHTS' }),
          gauge('OXYGEN', [2.05, 0]), gauge('SUPPLY', [3.05, 0]), gauge('TRIM', [3.05, 1]),
          tog('UC_BLIND', 'Undercarriage indicator blind', [1, 1], ['DOWN', 1], ['UP', 0], { name: 'U/C BLIND' }),
          lamp('GEAR_UP', 'Undercarriage lamp UP', [2, 0.9], '#ff4a3d', { name: 'U/C UP' }), lamp('GEAR_DOWN', 'Undercarriage lamp DOWN', [2, 1.6], '#3fe060', { name: 'DOWN' }),
          tog('MAGNETO0', 'Magneto switch 1', [0, 2], ['ON', 1], ['OFF', 0], { name: 'MAG 1' }), tog('MAGNETO1', 'Magneto switch 2', [1, 2], ['ON', 1], ['OFF', 0], { name: 'MAG 2' }),
          gauge('CLOCK', [3.05, 2]), turn('CLK_PINION', 'Clock knob', [3.05, 3], { pulled: 'CLK_PINION_PULL', name: 'CLOCK' }), gauge('BRAKES', [0.6, 3]),
          gauge('AIRSPEED', [4.6, 0]), gauge('HORIZON', [5.7, 0]), gauge('CLIMB', [6.8, 0]), gauge('ALTITUDE', [4.6, 1]), gauge('GYRO', [5.7, 1]), gauge('TURN', [6.8, 1]),
          turn('ALT_MBAR', 'Altimeter setting knob', [4.6, 2], { name: 'ALTIMETER' }), turn('DI', 'Directional gyro knob', [5.7, 2], { name: 'GYRO' }),
          knob('PITLITE_LH', 'Port floodlight dimmer', [4.2, 3], { name: 'PORT LIGHT' }), push('BOOSTER', 'Booster coil button', [5.2, 3], { guard: 'BOOSTER_COVER', name: 'BOOSTER COIL' }),
          push('STARTER', 'Starter button', [6.2, 3], { guard: 'STARTER_COVER', name: 'STARTER' }), knob('PITLITE_RH', 'Starboard floodlight dimmer', [7.2, 3], { name: 'STBD LIGHT' }),
          gauge('VOLTS', [8.3, 0]), gauge('RPM', [9.5, 0]), gauge('BOOST', [10.7, 0]), gauge('OIL PRESS', [11.9, 0]), gauge('OIL TEMP', [11.9, 1]), gauge('RADIATOR', [11.9, 2]),
          tog('BLOWER', 'Supercharger switch', [8.3, 1], ['M.S.', 1], ['AUTO', 0], { name: 'SUPERCHARGER' }), lamp('CHARGER_SEC_GEAR_LIGHT', 'Supercharger high gear lamp', [9.5, 1], '#ff4a3d', { name: 'F.S. GEAR' }),
          gauge('FUEL', [9.5, 2]), push('FUEL_GAUGE', 'Fuel gauge button', [9.5, 3], { name: 'SHOW FUEL' }), lamp('FUEL_PRESS_LIGHT', 'Fuel pressure lamp', [10.7, 3], '#ff4a3d', { name: 'FUEL PRESSURE' }),
        ], { style: 'instrument', cw: 81, rh: 106 }),
        panel('compass', 'Compass', [24, 658], [2, 1], [turn('COMPASS_RING', 'Compass course ring', [0.5, 0], { r: 20, name: 'COURSE RING' })]),
        panel('fuel', 'Fuel', [196, 658], [4, 1], [
          tog('FUEL_COCK', 'Main fuel cock', [0, 0], ['ON', 1], ['OFF', 0], { name: 'MAIN COCK' }),
          knob('PRIMER_TURN', 'Primer pump, turn to unlock', [1, 0], { name: 'PRIMER TURN', text: 'pot', bind: { axis: undefined }, note: 'Turned out it is unlocked, and only then can it be pumped.' }),
          push('PRIMER_PULL', 'Primer pump', [2, 0], { name: 'PRIMER PUMP', positions: [['pulled', 1], ['in', 0]], bind: { flip: undefined, 1: 'Engine Controls › Primer' } }),
          tog('TANK_PRS', 'Fuel tank pressure cock', [3, 0], ['ON', 1], ['OFF', 0], { name: 'TANK PRESSURE' }),
        ]),
        panel('stick', 'Control stick', [512, 658], [5, 1], [
          tog('SAFETY', 'Gun safety lever', [0, 0], ['FIRE', 1], ['SAFE', 0], { name: 'SAFETY', assumed: 'DCS only names it a toggle: 1 is taken as FIRE' }),
          push('BUTTON_MG', 'Machine gun trigger', [1, 0], { name: 'M. GUNS' }), push('BUTTON_CAN', 'Cannon trigger', [2, 0], { name: 'CANNONS' }), push('BUTTON_LINKED', 'Trigger for all guns', [3, 0], { name: 'ALL GUNS' }),
          knob('WHEEL_BRAKES', 'Wheel brake lever', [4, 0], { name: 'BRAKES', text: 'lever angle' }),
        ], { style: 'floor' }),
      ],
    },
    {
      id: 'right', name: 'Right side', title: 'RIGHT SIDE  ·  seen from the seat', slot: 'S', forward: 'left',
      panels: [
        panel('uc', 'Undercarriage', [24, 54], [4, 2], [
          lever('UC', 'Undercarriage lever', [0, 0], [['UP', 0], ['DOWN', 1]], { span: 2, cols: 2, name: 'UNDERCARRIAGE', knob: '#d9d4c4' }),
          tog('UC_DOWN_C', 'Undercarriage indicator switch', [2, 0], ['ON', 1], ['OFF', 0], { name: 'U/C INDICATOR' }),
          pull('UC_EMER', 'Undercarriage emergency lever', [3, 0], { name: 'EMERGENCY DOWN' }),
          push('WOBBLE_PUMP', 'Hand fuel pump', [2, 1], { name: 'HAND FUEL PUMP', positions: [['pumped', 1], ['back', 0]], spring: true, note: 'A lever with a microswitch at one end: each stroke pumps once.' }),
          tog('DEICER', 'Windscreen de-icer', [3, 1], ['ON', 1], ['OFF', 0], { name: 'DE-ICER' }),
        ]),
        panel('signal', 'Signal lamps', [340, 54], [3, 1], [
          three('MORSE_UP_MODE', 'Upward signal lamp', [0, 0], ['STEADY', 0], ['OFF', 1], ['MORSE', 2], { name: 'UPWARD' }),
          push('MORSE_KEY', 'Morse key', [1, 0]),
          three('MORSE_DN_MODE', 'Downward signal lamp', [2, 0], ['STEADY', 0], ['OFF', 1], ['MORSE', 2], { name: 'DOWNWARD' }),
        ]),
        panel('droptank', 'Drop tank', [340, 206], [3, 1], [
          tog('DROPTANK_COCK', 'Drop tank fuel cock', [0, 0], ['ON', 1], ['OFF', 0], { name: 'FUEL COCK' }), pull('DROPTANK_JETT', 'Drop tank release', [2, 0], { name: 'RELEASE' }),
        ]),
        panel('iff', 'IFF', [584, 54], [4, 1], [
          push('IFF_0', 'IFF detonator 1', [0, 0], { guard: 'IFF_COVER', name: 'DETONATE 1' }), push('IFF_1', 'IFF detonator 2', [1, 0], { red: true, name: 'DETONATE 2', note: 'Under the same cover as the first one.' }),
          tog('IFF_B', 'IFF circuit B', [2, 0], ['ON', 1], ['OFF', 0], { name: 'CIRCUIT B' }), tog('IFF_D', 'IFF circuit D', [3, 0], ['ON', 1], ['OFF', 0], { name: 'CIRCUIT D' }),
        ]),
        panel('canopy', 'Canopy', [584, 206], [4, 1], [
          tog('HATCH', 'Canopy', [0, 0], ['OPEN', 1], ['CLOSED', 0]), pull('HATCH_JETTISON', 'Canopy jettison ball', [2, 0], { cols: 2, name: 'JETTISON CANOPY' }),
        ]),
      ],
      notes: [{ x: 900, y: 60, w: 276, lines: [{ text: 'Spare', spare: 'S' }] }],
    },
  ],
};
