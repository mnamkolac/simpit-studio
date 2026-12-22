// The warbird cockpit: one set of modules for four piston fighters. Notation: see tools/cockpit.mjs.
import { btn, enc, knob, lamp, lever, light, pull, rot, tog } from '../cockpit.mjs';

export const aircraft = {
  C: { id: 'f4u-1d', name: 'F4U-1D Corsair', list: 'F4U-1D' },
  T: { id: 'p-47d', name: 'P-47D Thunderbolt', list: 'P-47D' },
  M: { id: 'mosquito', name: 'Mosquito FB VI', list: 'Mosquito' },
  S: { id: 'spitfire-ix', name: 'Spitfire LF Mk IX', list: 'SpitfireLFMkIX' },
};

export const cockpit = {
  id: 'warbird', order: 5, name: 'Warbird cockpit', shortName: 'Warbird', title: 'Warbird cockpit I/O map',
  intro: 'One cockpit for four piston fighters: F4U-1D, P-47D, Mosquito and Spitfire IX. Three modules with one board each, and a small one for the throttle. The program on the PC knows what every switch means in the aircraft you fly.',
  rules: [
    '**One board per module is enough, plus a Pro Micro for the throttle.** Use more if you like: see Boards. Each has its own USB cable, or one board has the cable and the others hang on it.',
    '**The rest position of every switch has no contact**, as in the P-51D.',
    '**Trims are endless encoders**, because each aircraft starts with its own trim setting.',
    '**A switch an aircraft doesn\'t have does nothing there.** The list of aircraft says which ones.',
    '**The module lights follow the MODULE LIGHTS dial** on the right console, also without a sim running.',
  ],
  modules: [
    { slot: 'L', name: 'LEFT', where: 'Left console: levers, trim, fuel, gear', title: 'LEFT MODULE  ·  seen from the seat', forward: 'end', shelves: [
      [
        { id: 'quadrant', name: 'Throttle quadrant', slot: 'T', cols: 7, items: [
          lever('throttle1', 'THROTTLE 1', { C: 'ECU_THROTTLE', M: 'THROTTLE_CONTROL_L', note: 'Also bind it as an axis where the aircraft has no DCS-BIOS throttle (P-47, Spitfire).' }),
          lever('throttle2', 'THROTTLE 2', { M: 'THROTTLE_CONTROL_R' }),
          lever('prop1', 'PROP 1', { C: 'ECU_RPM', T: 'PROP_RPM_LVR', M: 'PROP_CONTROL_L', S: 'PROP' }),
          lever('prop2', 'PROP 2', { M: 'PROP_CONTROL_R' }),
          lever('boost', 'TURBO|BOOST', { T: 'BOOST_LVR' }),
          rot('mixture', 'MIXTURE', ['CUT-OFF', 'LEAN', 'RICH', 'FULL'], { C: 'ECU_MIXTURE', T: 'MIX_LVR:0,21845,43690,65535', M: 'MIXTURE:0,1,1,1 + PORT_CUT_OUT:1,0,0,0 + STBD_CUT_OUT:1,0,0,0', S: 'MIX:0,1,1,1', lever: true }),
          btn('mic', 'MIC', { T: 'VHF_PTT_BTN', M: 'SCR_PTT', hid: true }),
        ] },
        { id: 'trim', name: 'Trim', cols: 3, items: [
          enc('trimelev', 'ELEVATOR', { C: 'TRIM_ELEVATOR', T: 'TRIM_WH_ELEVATOR', M: 'ELEVATOR_TRIM', S: 'TRIM_WHEEL' }),
          enc('trimrud', 'RUDDER', { C: 'TRIM_RUDDER', T: 'TRIM_WH_RUDDER', M: 'RUDDER_TRIM', S: 'RTRIM_WHEEL' }),
          enc('trimail', 'AILERON', { C: 'TRIM_AILERON', T: 'TRIM_WH_AILERON', M: 'AILERON_TRIM' }),
        ] },
      ],
      [
        { id: 'gear', name: 'Gear and flaps', cols: 6, items: [
          tog('gear', 'LANDING GEAR', ['DOWN', 'UP'], { C: 'GEAR_BRAKE_HANDLE:2,1', T: 'GEAR_LVR:1,0', M: 'CHASSIS_LVR:0,2', S: 'UC:1,0', lever: true, hold: true, note: 'A microswitch at each end; between them the last one counts.' }),
          rot('flaps', 'FLAPS', ['UP', '10', '20', '30', '40', '50'], { C: 'FLAPS_LEVER', T: 'FLAPS_LVR:0,2,2,2,2,2', M: 'FLAPS_LVR:0,2,2,2,2,2', S: 'FLAPS:0,1,1,1,1,1', lever: true }),
          tog('divebrake', 'DIVE BRAKE', ['OFF', 'ON'], { C: 'GEAR_BRAKE_HANDLE:x,0', T: 'RECOV_FLAP_SW', guard: { T: 'RECOV_FLAP_SW_C' }, note: 'F4U: ON lowers the wheels as brakes. Move the gear lever to raise them again.' }),
          tog('tailwheel', 'TAIL WHEEL', ['FREE', 'LOCK'], { C: 'TAIL_WHEEL_LOCK:1,0', T: 'TAIL_LOCK' }),
          pull('gearemer', 'GEAR EMERG', { M: 'CHASSIS_GATE', S: 'UC_EMER' }),
        ] },
        { id: 'wing', name: 'Wing fold, brake', cols: 3, items: [
          tog('wingfold', 'WING FOLD', ['SPREAD', 'OFF', 'FOLD'], { C: 'WING_FOLD' }),
          tog('winglock', 'WING LOCK', ['FREE', 'LOCK'], { C: 'WING_LOCK' }),
          pull('parkbrake', 'PARK BRAKE', { T: 'PARK_BRAKE', M: 'STICK_WH_BRK_LOCK' }),
        ] },
        { id: 'cooling', name: 'Cooling and air', cols: 4, items: [
          tog('cowl', 'COWL FLAPS', ['CLOSE', 'OFF', 'OPEN'], { C: 'COOLING_FLAPS_ENGINE', T: 'COWL_FLAP_SW:0,x,1', M: 'PORT_RAD_FLAP:0,x,1', S: 'RADIATOR:0,x,1' }),
          tog('intercool', 'INTERCOOLER', ['CLOSE', 'OFF', 'OPEN'], { C: 'COOLING_FLAPS_INTERCOOLER', T: 'INTCOOL_FLP_SW' }),
          tog('oilcool', 'OIL COOLER', ['CLOSE', 'OFF', 'OPEN'], { C: 'COOLING_FLAPS_OIL', T: 'OILCOOL_FLP_SW', M: 'STBD_RAD_FLAP:0,x,1' }),
          tog('airfilter', 'AIR FILTER', ['OFF', 'ON'], { T: 'AIRFILTER', M: 'AIR_FILTER', S: 'CARB_AIR' }),
        ] },
      ],
      [
        { id: 'fuel', name: 'Fuel', cols: 7, items: [
          rot('fuelsel', 'FUEL TANK', ['OFF', 'MAIN', 'RESERVE', 'LEFT', 'RIGHT', 'CENTER'], { C: 'FUEL_SELECTOR:0,1,2,4,3,5', T: 'MAIN_FUEL_SEL:2,0,3,1,1,1', M: 'PORT_FUEL_COCK:0,1,2,2,2,2 + STBD_FUEL_COCK:0,1,2,2,2,2', S: 'FUEL_COCK:0,1,1,1,1,1' }),
          tog('droptank', 'DROP TANKS', ['OFF', 'LEFT', 'RIGHT'], { T: 'DROP_TANK_SEL', S: 'DROPTANK_COCK:0,1,1', M: 'TRANSFER_COCK_OUT:0,1,1', rest: 0 }),
          tog('fuelpump', 'FUEL PUMP', ['OFF', 'ON'], { C: 'PILOT_DISTRO_FUEL_PUMP_SWITCH', T: 'MSB_BOOSTERPUMP:0,65535', M: 'FUEL_PUMP_SW', S: 'FUEL_PUMP' }),
          tog('tankpress', 'TANK PRESS', ['OFF', 'ON'], { C: 'EMERGENCY_PRESSURE_RELEASE', M: 'TANK_PRESS', S: 'TANK_PRS' }),
          btn('primer', 'PRIMER', { C: 'PILOT_DISTRO_PRIMER_SWITCH', T: 'PRIMER_PULL', S: 'PRIMER_PULL' }),
          btn('handpump', 'HAND PUMP', { C: 'HYD_HAND_PUMP', T: 'HYDR_HP', S: 'WOBBLE_PUMP' }),
        ] },
        { id: 'jettison', name: 'Emergency release', cols: 3, items: [
          pull('jettleft', 'LEFT', { C: 'DROP_LEFT', T: 'JETT_STORES_L', M: 'JETT_W_TANK', S: 'DROPTANK_JETT' }),
          pull('jettcenter', 'CENTER', { C: 'BOMB_BOX_RELEASE_PYLON', T: 'JETT_STORES_B', M: 'JETT_CONT' }),
          pull('jettright', 'RIGHT', { C: 'DROP_RIGHT', T: 'JETT_STORES_R' }),
        ] },
        { id: 'charger', name: 'Supercharger', cols: 2, items: [
          tog('charger', 'BLOWER', ['NEUTRAL', 'LOW', 'HIGH'], { C: 'ECU_SUPERCHARGER', M: 'SUPERCHARGER:0,0,1', S: 'BLOWER:1,1,0', rest: 0 }),
          btn('waterinj', 'WATER INJ', { T: 'NOS_BTN', S: 'MS_TEST' }),
        ] },
      ],
    ] },
    { slot: 'F', name: 'FRONT', where: 'Front panel: start, weapons, sight, instruments', title: 'FRONT MODULE', shelves: [
      [
        { id: 'warn', name: 'Warning lamps', cols: 8, items: [
          lamp('lgearl', 'GEAR L|DOWN', '#4be06a', { T: 'GEAR_GN_L', M: 'GEAR_DN_L_L', S: 'GEAR_DOWN' }),
          lamp('lgearr', 'GEAR R|DOWN', '#4be06a', { T: 'GEAR_GN_L', M: 'GEAR_DN_R_L', S: 'GEAR_DOWN' }),
          lamp('lgearup', 'GEAR UP', '#ff4a3d', { T: 'GEAR_RD_L', M: 'GEAR_UP_L_L', S: 'GEAR_UP' }),
          lamp('lfuelp', 'FUEL|PRESSURE', '#ff4a3d', { M: 'FUEL_PRESS_WARN_L_L', S: 'FUEL_PRESS_LIGHT' }),
          lamp('lfuel', 'FUEL|LOW', '#ffb21e', { T: 'FUEL_LVL_WARN_L', M: 'FUEL_PRESS_WARN_L_R' }),
          lamp('lstall', 'STALL|TURBO', '#ff4a3d', { C: 'DASH_STALL_WARN', T: 'TURB_OVER_SP_L' }),
          lamp('lcharger', 'BLOWER|WATER', '#ffb21e', { C: 'DASH_WATER_INJECT_LOW', S: 'CHARGER_SEC_GEAR_LIGHT' }),
          lamp('lbomb', 'BOMB|DOORS', '#ffb21e', { M: 'BOMB_DOOR_L', C: 'ROCKET_STATION_READY_LIGHT' }),
        ] },
        { id: 'sight', name: 'Gunsight', cols: 5, items: [
          tog('sightpower', 'SIGHT', ['ALT', 'OFF', 'ON'], { C: 'GUN_BOX_GUNSIGHT', M: 'REFLECTOR_SIGHT_SW:1,0,1', S: 'GUNSIGHT_SWITCH:1,0,1' }),
          knob('sightdim', 'BRIGHT', { C: 'GUN_BOX_LIGHT_INTENSITY', T: 'MSB_GUNSIGHT', M: 'GUNSIGHT_L_DIM', S: 'GUNSIGHT_DIMMER' }),
          knob('sightspan', 'SPAN', { T: 'WING_SPAN_SEL', M: 'GUNSIGHT_SPAN', S: 'GUNSIGHT_BASE' }),
          knob('sightrange', 'RANGE', { T: 'TARGET_RANGE_SEL', M: 'GUNSIGHT_RANGE', S: 'GUNSIGHT_RANGE' }),
          tog('sighttint', 'TINT, MASK', ['OFF', 'ON'], { T: 'RET_MASK_LVR', S: 'GUNSIGHT_TINT' }),
        ] },
      ],
      [
        { id: 'start', name: 'Ignition and start', cols: 13, items: [
          rot('mags1', 'MAGNETOS 1', ['OFF', 'R', 'L', 'BOTH'], { C: 'IGNITION_MAGS', T: 'MAGNETO_SEL:0,2,1,3', M: 'PORT_MAGNETO_1:0,0,1,1 + PORT_MAGNETO_2:0,1,0,1', S: 'MAGNETO0:0,0,1,1 + MAGNETO1:0,1,0,1' }),
          rot('mags2', 'MAGNETOS 2', ['OFF', 'R', 'L', 'BOTH'], { M: 'STBD_MAGNETO_1:0,0,1,1 + STBD_MAGNETO_2:0,1,0,1' }),
          btn('starter1', 'STARTER 1', { C: 'PILOT_DISTRO_STARTER_SWITCH', T: 'STARTER_SW:1,2', M: 'PORT_START_SW', S: 'STARTER', guard: { C: 'PILOT_DISTRO_STARTER_SWITCH_COVER', M: 'PORT_START_CVR + STBD_START_CVR', S: 'STARTER_COVER' } }),
          btn('starter2', 'STARTER 2', { T: 'STARTER_SW:1,0', M: 'STBD_START_SW', note: 'P-47: this one winds up the flywheel, starter 1 engages it.' }),
          btn('coil', 'BOOST COIL', { M: 'PORT_BOOST_SW + STBD_BOOST_SW', S: 'BOOSTER', guard: { M: 'PORT_BOOST_CVR + STBD_BOOST_CVR', S: 'BOOSTER_COVER' } }),
          btn('dilute', 'OIL DILUTION', { T: 'MSB_DILUTE', M: 'PORT_OIL_DILUTION + STBD_OIL_DILUTION', S: 'DILUTER' }),
          tog('feather1', 'FEATHER 1', ['OFF', 'ON'], { M: 'PORT_AIRSCREW' }),
          tog('feather2', 'FEATHER 2', ['OFF', 'ON'], { M: 'STBD_AIRSCREW' }),
          btn('fire1', 'FIRE EXT 1', { M: 'PORT_EXTG_BTN', guard: { M: 'PORT_EXTG_CVR + STBD_EXTG_CVR' } }),
          btn('fire2', 'FIRE EXT 2', { M: 'STBD_EXTG_BTN' }),
        ] },
      ],
      [
        { id: 'arms', name: 'Weapons', cols: 13, items: [
          tog('master', 'MASTER ARM', ['SAFE', 'ARM'], { C: 'GUN_BOX_MASTER_ARM', T: 'GUNS_SW:1,0', M: 'GUN_MASTER', S: 'SAFETY', guard: { T: 'GUNS_SW_C', M: 'GUN_MASTER_CVR' } }),
          tog('gunin', 'GUNS INBD', ['OFF', 'ON'], { C: 'GUN_BOX_INBOARD' }),
          tog('gunmid', 'GUNS CTR', ['OFF', 'ON'], { C: 'GUN_BOX_CENTER' }),
          tog('gunout', 'GUNS OUTBD', ['OFF', 'ON'], { C: 'GUN_BOX_OUTBOARD' }),
          pull('gunchgl', 'CHARGE L', { C: 'GUN_CHARGE_L' }),
          pull('gunchgr', 'CHARGE R', { C: 'GUN_CHARGE_R' }),
          tog('camera', 'GUN CAMERA', ['OFF', 'ON'], { C: 'GUN_BOX_CAMERA:1,0', M: 'CINE_CAM' }),
          tog('bombl', 'BOMB LEFT', ['OFF', 'ON'], { C: 'BOMB_BOX_RELEASE_L', T: 'L_WING_BOMB_SW', M: 'WING_ORD_1', guard: { T: 'L_WING_BOMB_SW_C + B_WING_BOMB_SW_C + R_WING_BOMB_SW_C', M: 'BOMB_PANEL_CVR' } }),
          tog('bombc', 'BOMB CTR', ['OFF', 'ON'], { C: 'BOMB_BOX_RELEASE_PYLON', T: 'B_WING_BOMB_SW', M: 'FUSELAGE_BOMB_3 + FUSELAGE_BOMB_4' }),
          tog('bombr', 'BOMB RIGHT', ['OFF', 'ON'], { C: 'BOMB_BOX_RELEASE_R', T: 'R_WING_BOMB_SW', M: 'WING_ORD_2' }),
          tog('bombarm', 'BOMB FUZE', ['NOSE', 'SAFE', 'TAIL'], { C: 'BOMB_BOX_ARMING', T: 'ARM_L_HAND:1,0,1 + ARM_B_HAND:1,0,1 + ARM_R_HAND:1,0,1', M: 'NOSE_BOMBS:1,0,0 + TAIL_BOMBS:0,0,1' }),
          tog('bombdoor', 'BOMB DOORS', ['CLOSE', 'OPEN'], { M: 'BOMB_DOORS_LVR:0,2' }),
          tog('rktarm', 'ROCKETS', ['SAFE', 'ARM'], { C: 'ROCKET_STATION_ARM_SAFE', T: 'OAP_READY_SW_C + OAP_READY_SW + OAP_SEL_SW', M: 'RKT_MASTER_SW' }),
          tog('rktmode', 'ROCKET MODE', ['SINGLE', 'AUTO'], { C: 'ROCKET_STATION_SINGLE_AUTO', T: 'RKT_REL_MODE:1,2', M: 'RKT_SALVO_SW' }),
          btn('rktfire', 'ROCKET FIRE', { C: 'ROCKETS_FIRE', M: 'RKT_FIRING_SW', T: 'STICK_SEC_TRIGGER' }),
        ] },
      ],
      [
        { id: 'dials', name: 'Instrument knobs', cols: 8, items: [
          enc('altset', 'ALTIMETER', { C: 'SET_ALTIMETER_PRESSURE', T: 'ALT_SET_PRESS', M: 'ALT_SET', S: 'ALT_MBAR' }),
          enc('gyro', 'GYRO SET', { C: 'DIRECTIONAL_GYRO_SET', T: 'DI', M: 'DI_SET', S: 'DI' }),
          btn('gyrocage', 'GYRO CAGE', { C: 'DIRECTIONAL_GYRO_CAGE' }),
          tog('horizon', 'HORIZON', ['FREE', 'CAGE'], { C: 'GYRO_HORIZON_CAGE', T: 'AH_CAGE' }),
          btn('gmeter', 'G RESET', { C: 'ACCELEROMETER_RESET_BUTTON', T: 'ACCEL_RESET' }),
          enc('clock', 'CLOCK', { C: 'CLOCK_ADJUSTMENT_ROTARY', T: 'CLK_PINION', M: 'CLOCK_PIN_TURN', S: 'CLK_PINION', pull: { T: 'CLK_PINION_PULL', M: 'CLOCK_PIN_PULL', S: 'CLK_PINION_PULL', C: 'CLOCK_ADJUSTMENT_BUTTON:1,2' } }),
          btn('lamptest', 'LAMP TEST', { T: 'LAND_WARN_GN_T_BTN + LAND_WARN_RD_T_BTN + FUEL_PRESS_T_BTN + TURB_OVER_SP_T_BTN', C: 'DASH_STALL_WARN_TEST' }),
        ] },
      ],
    ] },
    { slot: 'R', name: 'RIGHT', where: 'Right console: electrics, lights, radio, oxygen, canopy', title: 'RIGHT MODULE  ·  seen from the seat', forward: 'start', shelves: [
      [
        { id: 'elec', name: 'Electrics', cols: 4, items: [
          tog('battery', 'BATTERY', ['OFF', 'ON'], { C: 'PILOT_DISTRO_BATTERY_SWITCH', T: 'BATTERY_SW', M: 'MASTER_SWITCH' }),
          tog('generator', 'GENERATOR', ['OFF', 'ON'], { T: 'MSB_GENERATOR' }),
          tog('pitot', 'PITOT HEAT', ['OFF', 'ON'], { T: 'MSB_PITOT', M: 'PITOT_SW', S: 'PITOT' }),
          tog('compass', 'COMPASS', ['OFF', 'ON'], { M: 'REP_COMPASS_SW1 + REP_COMPASS_SW2' }),
        ] },
        { id: 'extlight', name: 'Outside lights', cols: 9, items: [
          tog('wing', 'WING', ['DIM', 'OFF', 'BRIGHT'], { C: 'PILOT_DISTRO_WING_LIGHTS_SWITCH', T: 'MSB_NAV1', M: 'NAV_L_SW:1,0,1', S: 'NAV_LIGHTS:1,0,1' }),
          tog('tail', 'TAIL', ['DIM', 'OFF', 'BRIGHT'], { C: 'PILOT_DISTRO_TAIL_LIGHTS_SWITCH', T: 'MSB_NAV2' }),
          tog('formation', 'FORMATION', ['DIM', 'OFF', 'BRIGHT'], { C: 'PILOT_DISTRO_FORMATION_LIGHTS_SWITCH + PILOT_DISTRO_SECTION_LIGHTS_SWITCH', M: 'RESIN_L_SW:1,0,1' }),
          tog('landing', 'LANDING', ['OFF', 'ON'], { C: 'PILOT_DISTRO_APPROACH_LIGHTS_SWITCH', T: 'MSB_LANDING:1,2', M: 'PORT_LAND_L_SW + STBD_LAND_L_SW' }),
          tog('recred', 'RECOG RED', ['STEADY', 'OFF', 'KEY'], { C: 'PILOT_DISTRO_RECOGNITION_LIGHT_SWITCH_RED', T: 'RLB_RED:2,1,0' }),
          tog('recgreen', 'RECOG GREEN', ['STEADY', 'OFF', 'KEY'], { C: 'PILOT_DISTRO_RECOGNITION_LIGHT_SWITCH_GREEN', T: 'RLB_GREEN:2,1,0' }),
          tog('recamber', 'RECOG AMBER', ['STEADY', 'OFF', 'KEY'], { C: 'PILOT_DISTRO_RECOGNITION_LIGHT_SWITCH_AMBER', T: 'RLB_YELLOW:2,1,0', S: 'MORSE_DN_MODE', M: 'DOWNWARD_LVR' }),
          tog('recwhite', 'RECOG WHITE', ['STEADY', 'OFF', 'KEY'], { C: 'PILOT_DISTRO_EXTERIOR_LIGHTS_SWITCH:2,1,0', T: 'RLB_WHITE:2,1,0', S: 'MORSE_UP_MODE', M: 'UPWARD_LVR' }),
          btn('morse', 'MORSE KEY', { T: 'RLB_KEY', M: 'MORSE_KEY', S: 'MORSE_KEY' }),
        ] },
      ],
      [
        { id: 'radio', name: 'Radio', cols: 7, items: [
          rot('channel', 'CHANNEL', ['OFF', 'A', 'B', 'C', 'D'], { C: 'C30A_ON_OFF_SWITCH:0,1,1,1,1 + C30A_CHANNEL_SELECTOR:x,0,1,2,3', T: 'RCTRL_OFF:1,0,0,0,0 + RCTRL_A:0,1,0,0,0 + RCTRL_B:0,0,1,0,0 + RCTRL_C:0,0,0,1,0 + RCTRL_D:0,0,0,0,1', S: 'RCTRL_OFF:1,0,0,0,0 + RCTRL_A:0,1,0,0,0 + RCTRL_B:0,0,1,0,0 + RCTRL_C:0,0,0,1,0 + RCTRL_D:0,0,0,0,1', M: 'RADIO_OFF:1,0,0,0,0 + RADIO_A:0,1,0,0,0 + RADIO_B:0,0,1,0,0 + RADIO_C:0,0,0,1,0 + RADIO_D:0,0,0,0,1' }),
          tog('radiomode', 'MODE', ['T', 'REM', 'R'], { T: 'RCTRL_T_MODE:0,2,1', M: 'RADIO_T_MODE', S: 'RCTRL_T_MODE:0,2,1' }),
          knob('radiovol', 'VOLUME', { C: 'RECEIVER_C38_VOLUME_ROTARY', T: 'RCTRL_VOL', M: 'RADIO_VOL' }),
          lamp('lradioa', 'A', '#f4f2e8', { T: 'VHF_RADIO_A_L', M: 'RADIO_A_L', S: 'RADIO_A_LIGHT' }),
          lamp('lradiob', 'B', '#f4f2e8', { T: 'VHF_RADIO_B_L', M: 'RADIO_B_L', S: 'RADIO_B_LIGHT' }),
          lamp('lradioc', 'C', '#f4f2e8', { T: 'VHF_RADIO_C_L', M: 'RADIO_C_L', S: 'RADIO_C_LIGHT' }),
          lamp('lradiod', 'D', '#f4f2e8', { T: 'VHF_RADIO_D_L', M: 'RADIO_D_L', S: 'RADIO_D_LIGHT' }),
          lamp('lradiotx', 'TX', '#ff4a3d', { T: 'VHF_RADIO_TX_L', M: 'RADIO_TX_L', S: 'RADIO_TX_LIGHT' }),
          tog('iff', 'IFF', ['OFF', 'ON'], { M: 'IFF_SW', S: 'IFF_B + IFF_D' }),
          btn('iffdestr', 'IFF DESTRUCT', { T: 'IFF_DESTR_1 + IFF_DESTR_2', M: 'IFF_DESRUCT_L_BTN + IFF_DESRUCT_R_BTN', S: 'IFF_0 + IFF_1', guard: { M: 'IFF_DESRUCT_CVR', S: 'IFF_COVER' } }),
        ] },
        { id: 'inlight', name: 'Cockpit lights', cols: 4, items: [
          light('modulelight', 'MODULE LIGHTS', { C: 'PILOT_DISTRO_LEFT_INSTRUMENT_BOARD_LIGHT_KNOB + PILOT_DISTRO_RIGHT_INSTRUMENT_BOARD_LIGHT_KNOB', T: 'MSB_UV', M: 'EMERG_L_DIM' }),
          knob('lightl', 'LEFT', { C: 'PILOT_DISTRO_LEFT_PANEL_LIGHT_KNOB', M: 'L_SIDE_L_DIM', S: 'PITLITE_LH' }),
          knob('lightr', 'RIGHT', { C: 'PILOT_DISTRO_RIGHT_PANEL_LIGHT_KNOB', M: 'FLOOD_L_DIM_R', S: 'PITLITE_RH' }),
          knob('lightc', 'COMPASS', { C: 'PILOT_DISTRO_CHARTBOARD_LIGHT_KNOB', T: 'MSB_COMPASS', M: 'COMPASS_L_DIM' }),
          tog('cockpitlt', 'COCKPIT LT', ['OFF', 'ON'], { C: 'PILOT_DISTRO_COCKPIT_LIGHTS_SWITCH', T: 'MSB_CPT_LIGHT:1,2', M: 'UV_L_SW' }),
        ] },
      ],
      [
        { id: 'oxygen', name: 'Oxygen, heat', cols: 7, items: [
          tog('oxygen', 'OXYGEN', ['OFF', 'ON'], { M: 'OXY_H_PRESS_VALVE + PORT_OXY_VALVE', S: 'OXY_VALVE' }),
          tog('automix', 'AUTO-MIX', ['OFF', 'ON'], { T: 'OXY_AUTOMIX' }),
          knob('oxyemer', 'EMERGENCY', { T: 'OXY_BYPASS' }),
          tog('vent', 'CABIN AIR', ['OFF', 'ON'], { T: 'COCKPIT_VENT_KNB', M: 'CABIN_HEATER_LVR' }),
          tog('defrost', 'DEFROST', ['OFF', 'ON'], { T: 'DEFROSTER_KNB', M: 'DE_ICE_PUMP', S: 'DEICER' }),
          tog('gunheat', 'GUN HEAT', ['OFF', 'ON'], { M: 'GUN_HEATER_LVR' }),
        ] },
        { id: 'canopy', name: 'Canopy', cols: 3, items: [
          tog('canopy', 'CANOPY', ['OPEN', 'OFF', 'CLOSE'], { C: 'CANOPY_HANDLE:1,0,1', T: 'CANOPY_SW:2,1,0', S: 'HATCH:1,x,0', note: 'F4U: either way presses the handle.' }),
          pull('canopyjett', 'JETTISON', { C: 'CANOPY_JETTISON_HANDLES', T: 'CANOPY_JETT_SW', M: 'DOOR_JETT', S: 'HATCH_JETTISON' }),
        ] },
      ],
    ] },
  ],
};
