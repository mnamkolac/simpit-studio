// What the switches of the three warbirds do in X-Plane 12 and MSFS 2024, in any propeller aircraft: neither brings these aircraft itself.
// Every name was in the P-51D's or the warbird cockpit's profiles before, where they were compared with the sims' own lists (docs/facts.md).
//
// role: [X-Plane, MSFS] as ways without `from`. A list of numbers is what each position gives, from the signal's 0 upwards.
const set = (to, text, o = {}) => ({ to, text, ...o }), full = v => (v === null ? null : Math.round(v * 16383));
const press = (cmd, text) => ({ text, acts: [null, cmd] });
const X = 'dref:sim/cockpit2/';
const roles = {
  gear: v => [set(`${X}controls/gear_handle_down`, 'Landing gear handle', { values: v }), { text: 'Landing gear handle', acts: v.map(d => (d ? 'event:GEAR_DOWN' : 'event:GEAR_UP')) }],
  gearEmergency: () => [{ text: 'Emergency gear extension', acts: ['cmd:sim/flight_controls/landing_gear_emer_off', 'cmd:sim/flight_controls/landing_gear_emer_on'] }, press('event:GEAR_PUMP', 'Pump the gear down')],
  flaps: v => [set(`${X}controls/flap_handle_request_ratio`, 'Flap handle', { values: v }), set('event:FLAPS_SET', 'Flap handle', { values: v.map(full) })],
  brakeflaps: v => [set(`${X}controls/speedbrake_ratio`, 'Speed brake', { values: v }), set('event:SPOILERS_SET', 'Spoilers', { values: v.map(full) })],
  mixture: v => [set(`${X}engine/actuators/mixture_ratio_all`, 'Mixture', { values: v }), set('event:MIXTURE_SET', 'Mixture', { values: v.map(full) })],
  mixtureLever: () => [set(`${X}engine/actuators/mixture_ratio_all`, 'Mixture', { scale: [0, 1], sure: false }), set('event:MIXTURE_SET', 'Mixture', { scale: [0, 16383], sure: false })],
  prop: () => [set(`${X}engine/actuators/prop_ratio_all`, 'Propeller lever', { scale: [0, 1] }), set('event:PROP_PITCH1_SET', 'Propeller lever', { scale: [0, 16383] })],
  elevatorTrim: () => [set(`${X}controls/elevator_trim`, 'Elevator trim', { scale: [-1, 1] }), set('event:ELEVATOR_TRIM_SET', 'Elevator trim', { scale: [-16383, 16383] })],
  rudderTrim: () => [set(`${X}controls/rudder_trim`, 'Rudder trim', { scale: [-1, 1] }), set('event:RUDDER_TRIM_SET', 'Rudder trim', { scale: [-100, 100] })],
  aileronTrim: () => [set(`${X}controls/aileron_trim`, 'Aileron trim', { scale: [-1, 1] }), set('event:AILERON_TRIM_SET', 'Aileron trim', { scale: [-100, 100] })],
  tailwheel: v => [set(`${X}controls/tailwheel_lock_ratio`, 'Tail wheel lock', { values: v }), set('var:TAILWHEEL LOCK ON,bool', 'Tail wheel lock', { values: v, acts: v.map(() => 'event:TOGGLE_TAILWHEEL_LOCK'), seek: true })],
  parkBrake: () => [set(`${X}controls/parking_brake_ratio`, 'Parking brake', { values: [0, 1] }), set('event:PARKING_BRAKE_SET', 'Parking brake', { values: [0, 1] })],
  wingFold: v => [null, set('event:SET_WING_FOLD', 'Wing fold', { values: v })],
  /** closed, open: numbers of the positions */
  cowl: (n, closed, open) => { const at = (a, b) => Array.from({ length: n }, (_, i) => (i === closed ? a : i === open ? b : null)); return [{ text: 'Cowl flaps', acts: at('cmd:sim/flight_controls/cowl_flaps_closed', 'cmd:sim/flight_controls/cowl_flaps_open') }, set('event:COWLFLAP1_SET', 'Cowl flaps', { values: at(0, 16383) })]; },
  carbHeat: () => [set(`${X}engine/actuators/carb_heat_ratio[0]`, 'Carburettor heat', { scale: [0, 1] }), set('event:ANTI_ICE_GRADUAL_SET_ENG1', 'Carburettor heat', { scale: [0, 16384] })],
  carbHeatSwitch: () => [set(`${X}engine/actuators/carb_heat_ratio[0]`, 'Carburettor heat', { values: [0, 1] }), set('event:ANTI_ICE_SET_ENG1', 'Carburettor heat', { values: [0, 1] })],
  /** 0 off, 1 left, 2 right, 3 both for each position */
  magnetos: v => [set(`${X}engine/actuators/ignition_key[0]`, 'Magnetos', { values: v }), [set('var:RECIP ENG LEFT MAGNETO:1,bool', 'Left magneto', { values: v.map(m => m & 1) }), set('var:RECIP ENG RIGHT MAGNETO:1,bool', 'Right magneto', { values: v.map(m => m >> 1) })]],
  starter: (n = 2) => { const at = (a, b) => Array.from({ length: n }, (_, i) => (i === n - 1 ? b : a)); return [{ text: 'Starter', acts: at(null, 'cmd:sim/starters/engage_starter_1') }, set('event:SET_STARTER1_HELD', 'Starter', { values: at(0, 1) })]; },
  primer: () => [set(`${X}engine/actuators/primer_on[0]`, 'Primer', { values: [0, 1] }), press('event:ENGINE_PRIMER', 'Primer')],
  fuelPump: () => [{ text: 'Fuel pumps', acts: ['cmd:sim/fuel/fuel_pumps_off', 'cmd:sim/fuel/fuel_pumps_on'] }, set('event:ELECT_FUEL_PUMP1_SET', 'Fuel pump', { values: [0, 1] })],
  fuel: (x, m, text) => [set(`${X}fuel/fuel_tank_selector`, `Fuel selector: ${text}`, { values: x }), set('event:FUEL_SELECTOR_SET', `Fuel selector: ${text}`, { values: m })],
  dropTank: event => [press('cmd:sim/flight_controls/drop_tank', 'Drop the tanks'), press(`event:RELEASE_DROP_TANK_${event}`, 'Drop the tank')],
  battery: () => [set(`${X}electrical/battery_on[0]`, 'Battery', { values: [0, 1] }), set('event:BATTERY1_SET', 'Battery', { values: [0, 1] })],
  generator: () => [set(`${X}electrical/generator_on[0]`, 'Generator', { values: [0, 1] }), { text: 'Alternator', acts: ['event:ALTERNATOR_OFF 1', 'event:ALTERNATOR_ON 1'] }],
  pitot: () => [set(`${X}ice/ice_pitot_heat_on_pilot`, 'Pitot heat', { values: [0, 1] }), set('event:PITOT_HEAT_SET', 'Pitot heat', { values: [0, 1] })],
  defrost: () => [set(`${X}ice/ice_window_heat_on`, 'Window heat', { values: [0, 1] }), set('event:WINDSHIELD_DEICE_SET', 'Windshield de-ice', { values: [0, 1] })],
  nav: v => [set(`${X}switches/navigation_lights_on`, 'Navigation lights', { values: v }), set('event:NAV_LIGHTS_SET', 'Navigation lights', { values: v })],
  beacon: v => [set(`${X}switches/beacon_on`, 'Beacon', { values: v }), set('event:BEACON_LIGHTS_SET', 'Beacon', { values: v })],
  strobe: v => [set(`${X}switches/strobe_lights_on`, 'Strobe lights', { values: v }), set('event:STROBES_SET', 'Strobe lights', { values: v })],
  taxi: v => [set(`${X}switches/taxi_light_on`, 'Taxi light', { values: v }), set('event:TAXI_LIGHTS_SET', 'Taxi light', { values: v })],
  landing: v => [set(`${X}switches/landing_lights_on`, 'Landing lights', { values: v }), set('event:LANDING_LIGHTS_SET', 'Landing lights', { values: v })],
  panelLights: v => [null, set('event:PANEL_LIGHTS_SET', 'Panel lights', { values: v })],
  avionics: () => [set(`${X}switches/avionics_power_on`, 'Avionics power', { values: [0, 1] }), set('event:AVIONICS_MASTER_SET', 'Avionics power', { values: [0, 1] })],
  flood: () => [set(`${X}switches/panel_brightness_ratio[0]`, 'Flood light', { scale: [0, 1] }), null],
  instrumentLight: () => [set(`${X}switches/instrument_brightness_ratio[0]`, 'Instrument light', { scale: [0, 1] }), null],
  panelLight: () => [set(`${X}switches/panel_brightness_ratio[1]`, 'Panel light', { scale: [0, 1] }), null],
  volume: () => [set(`${X}radios/actuators/audio_volume_com1`, 'COM 1 volume', { scale: [0, 1] }), null],
  sight: v => [set(`${X}switches/HUD_on`, 'HUD', { values: v }), null],
  sightLight: () => [set(`${X}switches/HUD_brightness_ratio`, 'HUD brightness', { scale: [0, 1] }), null],
  masterArm: v => [set(`${X}weapons/master_arm`, 'Master arm', { values: v }), null],
  fireMode: v => [set(`${X}weapons/fire_mode`, 'Fire mode single/ripple', { values: v }), null],
  fireRockets: () => [press('cmd:sim/weapons/fire_air_to_ground', 'Fire at the ground'), null],
  canopy: v => [set(`${X}switches/canopy_open`, 'Canopy', { values: v }), null],
  altimeter: () => [{ text: 'Altimeter setting', acts: ['cmd:sim/instruments/barometer_down', 'cmd:sim/instruments/barometer_up'] }, { text: 'Altimeter setting', acts: ['event:KOHLSMAN_DEC', 'event:KOHLSMAN_INC'] }],
  gyro: () => [{ text: 'Directional gyro', acts: ['cmd:sim/instruments/DG_sync_down', 'cmd:sim/instruments/DG_sync_up'] }, { text: 'Directional gyro', acts: ['event:GYRO_DRIFT_DEC', 'event:GYRO_DRIFT_INC'] }],
  lampTest: () => [press('cmd:sim/annunciator/test_all_annunciators', 'Lamp test'), null],
};
const lamps = {
  gearDown: [{ from: 'dref:sim/flightmodel2/gear/deploy_ratio[1]', text: 'Gear down', on: [0.99, 1.01] }, { from: 'var:GEAR LEFT POSITION,percent over 100', text: 'Gear down', on: [0.99, 1.01] }],
  gearMoving: [{ from: 'dref:sim/cockpit2/annunciators/gear_unsafe', text: 'Gear unsafe' }, { from: 'var:GEAR TOTAL PCT EXTENDED,percent over 100', text: 'Gear moving', on: [0.01, 0.98] }],
  fuelPressure: [{ from: 'dref:sim/cockpit2/annunciators/fuel_pressure_low[0]', text: 'Fuel pressure low' }, null],
  fuelLow: [{ from: 'dref:sim/cockpit2/annunciators/fuel_quantity', text: 'Fuel low' }, { from: 'var:WARNING FUEL,bool', text: 'Fuel low' }],
  stall: [{ from: 'dref:sim/cockpit2/annunciators/stall_warning', text: 'Stall' }, { from: 'var:STALL WARNING,bool', text: 'Stall' }],
};

const r = roles, ON = [0, 1], OUTER = [1, 0, 1];
export const plans = {
  spitfirelfmkix: {
    map: {
      UC: r.gear(ON), UC_EMER: r.gearEmergency(), FLAPS: r.flaps(ON), MIX: r.mixture(ON), PROP: r.prop(), TRIM_WHEEL: r.elevatorTrim(), RTRIM_WHEEL: r.rudderTrim(), CARB_AIR: r.carbHeatSwitch(), RADIATOR: r.cowl(2, 0, 1),
      MAGNETO0: [r.magnetos([0, 3])[0], set('var:RECIP ENG LEFT MAGNETO:1,bool', 'Left magneto', { values: ON })], MAGNETO1: [null, set('var:RECIP ENG RIGHT MAGNETO:1,bool', 'Right magneto', { values: ON })],
      STARTER: r.starter(), PRIMER_PULL: r.primer(), FUEL_PUMP: r.fuelPump(), FUEL_COCK: r.fuel([0, 4], ON, 'on = all'), DROPTANK_JETT: r.dropTank('ALL'), PITOT: r.pitot(), DEICER: r.defrost(),
      NAV_LIGHTS: r.nav(ON), MORSE_UP_MODE: r.strobe(OUTER), MORSE_DN_MODE: r.landing(OUTER), PITLITE_LH: r.flood(), PITLITE_RH: r.instrumentLight(), GUNSIGHT_SWITCH: r.sight(ON), GUNSIGHT_DIMMER: r.sightLight(), SAFETY: r.masterArm(ON), HATCH: r.canopy(ON), ALT_MBAR: r.altimeter(), DI: r.gyro(),
    },
    out: { GEAR_DOWN: lamps.gearDown, GEAR_UP: lamps.gearMoving, FUEL_PRESS_LIGHT: lamps.fuelPressure },
    about: ['In X-Plane magneto switch 1 turns both magnetos on; switch 2 has nothing to do.', ''],
  },
  'p-47d': {
    map: {
      GEAR_LVR: r.gear(ON), FLAPS_LVR: r.flaps([0, null, 1]), RECOV_FLAP_SW: r.brakeflaps(ON), MIX_LVR: r.mixtureLever(), PROP_RPM_LVR: r.prop(), TRIM_WH_ELEVATOR: r.elevatorTrim(), TRIM_WH_RUDDER: r.rudderTrim(), TRIM_WH_AILERON: r.aileronTrim(), TAIL_LOCK: r.tailwheel(ON), PARK_BRAKE: r.parkBrake(),
      CARBAIR: r.carbHeat(), MAGNETO_SEL: r.magnetos([0, 1, 2, 3]), STARTER_SW: r.starter(3), PRIMER_PULL: r.primer(), MAIN_FUEL_SEL: r.fuel([4, 2, 0, 5, null], [1, 6, 0, 1, null], 'main = all, external = center'),
      JETT_STORES_L: r.dropTank('1'), JETT_STORES_R: r.dropTank('2'), JETT_STORES_B: r.dropTank('ALL'), BATTERY_SW: r.battery(), MSB_GENERATOR: r.generator(), MSB_PITOT: r.pitot(), DEFROSTER_KNB: r.defrost(),
      MSB_NAV1: r.nav(OUTER), MSB_NAV2: r.beacon(OUTER), MSB_LANDING: r.landing([0, 0, 1]), RLB_WHITE: r.taxi(OUTER), RLB_RED: r.strobe(OUTER), MSB_CPT_LIGHT: r.panelLights(OUTER), MSB_UV: r.instrumentLight(), MSB_COMPASS: r.panelLight(), MSB_GUNSIGHT: r.sightLight(), RCTRL_VOL: r.volume(),
      GUNS_SW: r.masterArm([1, 0, 0]), RKT_REL_MODE: r.fireMode([null, 0, 2]), STICK_SEC_TRIGGER: r.fireRockets(), CANOPY_SW: r.canopy([0, null, 1]), ALT_SET_PRESS: r.altimeter(), DI: r.gyro(), LAND_WARN_RD_T_BTN: r.lampTest(), LAND_WARN_GN_T_BTN: r.lampTest(),
    },
    out: { GEAR_GN_L: lamps.gearDown, GEAR_RD_L: lamps.gearMoving, FUEL_LVL_WARN_L: lamps.fuelLow },
    about: ['', ''],
  },
  'f4u-1d': {
    map: {
      GEAR_BRAKE_HANDLE: [[r.gear([1, 0, 1])[0], r.brakeflaps([1, 0, 0])[0]], [r.gear([1, 0, 1])[1], r.brakeflaps([1, 0, 0])[1]]], FLAPS_LEVER: r.flaps([0, 0.2, 0.4, 0.6, 0.8, 1]), ECU_MIXTURE: r.mixture([0, 0.5, 0.8, 1]), ECU_RPM: r.prop(),
      TRIM_ELEVATOR: r.elevatorTrim(), TRIM_RUDDER: r.rudderTrim(), TRIM_AILERON: r.aileronTrim(), TAIL_WHEEL_LOCK: r.tailwheel([1, 0]), WING_FOLD: r.wingFold([0, null, 1]), COOLING_FLAPS_ENGINE: r.cowl(3, 0, 2), IGNITION_MAGS: r.magnetos([0, 2, 1, 3]),
      PILOT_DISTRO_STARTER_SWITCH: r.starter(), PILOT_DISTRO_PRIMER_SWITCH: r.primer(), PILOT_DISTRO_FUEL_PUMP_SWITCH: r.fuelPump(), PILOT_DISTRO_BATTERY_SWITCH: r.battery(), FUEL_SELECTOR: r.fuel([0, 4, 5, 3, 1, 2], [0, 1, 1, 3, 2, 6], 'main = all'),
      DROP_LEFT: r.dropTank('1'), DROP_RIGHT: r.dropTank('2'), PILOT_DISTRO_WING_LIGHTS_SWITCH: r.nav(OUTER), PILOT_DISTRO_TAIL_LIGHTS_SWITCH: r.beacon(OUTER), PILOT_DISTRO_FORMATION_LIGHTS_SWITCH: r.strobe(OUTER), PILOT_DISTRO_RECOGNITION_LIGHT_SWITCH_RED: r.taxi(OUTER), PILOT_DISTRO_RECOGNITION_LIGHT_SWITCH_GREEN: r.landing(OUTER),
      PILOT_DISTRO_COCKPIT_LIGHTS_SWITCH: r.panelLights(ON), PILOT_DISTRO_LEFT_PANEL_LIGHT_KNOB: r.flood(), PILOT_DISTRO_LEFT_INSTRUMENT_BOARD_LIGHT_KNOB: r.instrumentLight(), PILOT_DISTRO_RIGHT_PANEL_LIGHT_KNOB: r.panelLight(), RECEIVER_C38_VOLUME_ROTARY: r.volume(), C30A_ON_OFF_SWITCH: r.avionics(),
      GUN_BOX_GUNSIGHT: r.sight(OUTER), GUN_BOX_MASTER_ARM: r.masterArm(ON), ROCKET_STATION_SINGLE_AUTO: r.fireMode([0, 2]), ROCKETS_FIRE: r.fireRockets(), CANOPY_HANDLE: r.canopy(ON), DIRECTIONAL_GYRO_SET: r.gyro(), DASH_STALL_WARN_TEST: r.lampTest(),
    },
    out: { DASH_STALL_WARN: lamps.stall },
    about: ['', ''],
  },
  'bf-109k-4': {
    map: {
      LG_UP: [set(`${X}controls/gear_handle_down`, 'Landing gear up', { values: [null, 0] }), press('event:GEAR_UP', 'Landing gear up')], LG_DOWN: [set(`${X}controls/gear_handle_down`, 'Landing gear down', { values: [null, 1] }), press('event:GEAR_DOWN', 'Landing gear down')], LG_EMG_RLS: r.gearEmergency(),
      TRIM_WHEEL_UP: [press('cmd:sim/flight_controls/pitch_trim_up', 'Trim nose up'), press('event:ELEV_TRIM_UP', 'Trim nose up')], TRIM_WHEEL_DOWN: [press('cmd:sim/flight_controls/pitch_trim_down', 'Trim nose down'), press('event:ELEV_TRIM_DN', 'Trim nose down')],
      TAIL_LOCK: r.tailwheel(ON), RADIATOR_MODE: r.cowl(4, 1, 3), MAGNETOS: r.magnetos([0, 1, 2, 3]), STARTER_HNDL: r.starter(), FUEL_PRIMER_PUMP: r.primer(), FUEL_ON_OFF: r.fuelPump(), ORD_EMG_DUMP: r.dropTank('ALL'),
      BAT_ON_OFF: r.battery(), GEN_ON_OFF: r.generator(), RADIO_ON_OFF: r.avionics(), PIT_HEAT_ON_OFF: r.pitot(), NAV_LIGHTS_ON_OFF: r.nav(ON), L_UV_BRIGHT: r.flood(), R_UV_BRIGHT: r.instrumentLight(),
      SIGHT_BRIGHT: r.sightLight(), TRG_SAFETY: r.masterArm(ON), CANOPY_OPEN: r.canopy([1, 0]), ALT_PRESS_SET: r.altimeter(),
    },
    out: { LANDINGGEARGREENLIGHTLEFT: lamps.gearDown, LANDINGGEARGREENLIGHTRIGHT: lamps.gearDown, FUEL_RESERVE_LAMP: lamps.fuelLow },
    about: ['The flap buttons do nothing here.', 'The flap buttons do nothing here.'],
  },
};

/** The profiles of a pack for both sims */
export function simProfiles(pack, order) {
  const plan = plans[pack.id];
  return [['xplane', 'X-Plane 12'], ['msfs', 'MSFS 2024']].map(([sim, simName], n) => {
    const known = s => { if (!pack.signals[s]) throw new Error(`${pack.id}: ${s} is not in the pack`); return s; };
    const map = Object.entries(plan.map).flatMap(([from, both]) => [both[n]].flat().filter(Boolean).map(({ sure = true, ...way }) => {
      const max = pack.signals[known(from)].read?.max ?? pack.signals[from].write?.setMax, many = way.values ?? (pack.signals[from].kind === 'endless-dial' ? null : way.acts);
      if (many && many.length !== max + 1) throw new Error(`${pack.id}: ${from} has ${max + 1} positions, ${many.length} given for ${simName}`);
      return { from, ...way, ...(sure ? { sure } : {}) };
    }));
    const out = Object.entries(plan.out).flatMap(([to, both]) => (both[n] ? [{ from: both[n].from, to: known(to), ...Object.fromEntries(Object.entries(both[n]).filter(([k]) => k !== 'from')) }] : []));
    return {
      $schema: '../../schemas/profile.schema.json', format: 'simpit-profile', version: 1, id: `${pack.id}-${sim}`, order: order + n + 1, cockpit: pack.id, name: 'Any propeller aircraft', sim, simName,
      about: `For any propeller aircraft; ${simName} brings no ${pack.shortName} of its own. The throttle is a joystick axis, bound in ${sim === 'msfs' ? 'MSFS' : 'X-Plane'}.${plan.about[n] ? ` ${plan.about[n]}` : ''}`, map, out,
    };
  });
}
