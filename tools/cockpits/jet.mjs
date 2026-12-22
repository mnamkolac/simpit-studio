// The jet cockpit: one set of modules for five jets, and what of it works in the Mi-24P. Notation: see tools/cockpit.mjs.
import { btn, enc, knob, lamp, lever, light, pull, rot, tog } from '../cockpit.mjs';

export const aircraft = {
  H: { id: 'fa-18c', name: 'F/A-18C Hornet', list: 'FA-18C_hornet' },
  V: { id: 'f-16c', name: 'F-16C Viper', list: 'F-16C_50' },
  A: { id: 'a-10c', name: 'A-10C Warthog', list: 'A-10C', match: ['A-10C', 'A-10C_2'] },
  P: { id: 'f-4e', name: 'F-4E Phantom, front seat', list: 'F-4E', only: /^PLT_/, match: ['F-4E', 'F-4E-45MC'] },
  G: { id: 'mig-21bis', name: 'MiG-21bis', list: 'MiG-21Bis' },
  X: { id: 'mi-24p', name: 'Mi-24P Hind, pilot', list: 'Mi-24P', only: /^PLT_/ },
};

const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
export const cockpit = {
  id: 'jet', order: 6, name: 'Jet cockpit', shortName: 'Jet', title: 'Jet cockpit I/O map',
  intro: 'One cockpit for the F/A-18C, F-16C, A-10C, F-4E and MiG-21bis; the Mi-24P uses part of it. Three modules with one board each, and a small one for the throttle. The program on the PC knows what every switch means in the aircraft you fly.',
  rules: [
    '**One board per module is enough, plus a Pro Micro for the throttle.** Use more if you like: see Boards. Each has its own USB cable, or one board has the cable and the others hang on it.',
    '**The rest position of every switch has no contact**, as in the P-51D.',
    '**MFD frames are not in here.** Ready-made ones with 20 buttons each work next to this cockpit; the free space on the front module is for them.',
    '**A switch an aircraft doesn\'t have does nothing there.** The list of aircraft says which ones.',
    '**The module lights follow the CONSOLES dial** on the right console, also without a sim running.',
  ],
  modules: [
    { slot: 'L', name: 'LEFT', where: 'Left console: engine start, fuel, flight controls, outside lights, radio', title: 'LEFT MODULE  ·  seen from the seat', forward: 'end', shelves: [
      [
        { id: 'quadrant', name: 'Throttle', slot: 'T', cols: 6, items: [
          lever('throttle1', 'THROTTLE L', { note: 'No throttle signal in DCS-BIOS: bind it as an axis in the sim.' }),
          lever('throttle2', 'THROTTLE R', { note: 'No throttle signal in DCS-BIOS: bind it as an axis in the sim.' }),
          tog('speedbrake', 'SPEED BRAKE', ['IN', 'OFF', 'OUT'], { H: 'THROTTLE_SPEED_BRK:2,1,0', P: 'PLT_THROTTLE_SPEED_BRAKE', G: 'AIR_BRK:0,x,1' }),
          tog('dispense', 'DISPENSE', ['FLARE', 'OFF', 'CHAFF'], { H: 'THROTTLE_DISP_SW', V: 'CMDS_DISPENSE_BTN:1,0,1', P: 'PLT_THROTTLE_CM_DISPENSE:1,0,1', G: 'SPRD_DROP:1,0,1' }),
          btn('ptt', 'MIC', { G: 'RAD_PTT', hid: true }),
          btn('cage', 'CAGE', { H: 'THROTTLE_CAGE_BTN', P: 'PLT_THROTTLE_WPN_CAGE', hid: true }),
        ] },
        { id: 'start', name: 'Engine start', cols: 7, items: [
          tog('apu', 'APU, JFS', ['OFF', 'ON'], { H: 'APU_CONTROL_SW', V: 'JFS_SW:1,2', A: 'ENGINE_APU_START', G: 'APU_PWR', X: 'PLT_APU_START' }),
          tog('crank', 'CRANK', ['L', 'OFF', 'R'], { H: 'ENGINE_CRANK_SW', P: 'PLT_ENGINE_START', X: 'PLT_ENG_SEL_LR:0,x,1' }),
          tog('master1', 'ENG MASTER L', ['OFF', 'ON'], { V: 'FUEL_MASTER_SW', A: 'ENGINE_FUEL_FLOW_L', P: 'PLT_ENGINE_MASTER_L', G: 'PUMP_GR1', X: 'PLT_FIRE_VALVE_L', guard: { V: 'FUEL_MASTER_CV', X: 'PLT_FIRE_VALVE_L_CV + PLT_FIRE_VALVE_R_CV' } }),
          tog('master2', 'ENG MASTER R', ['OFF', 'ON'], { V: 'ENG_CONT_SW', A: 'ENGINE_FUEL_FLOW_R', P: 'PLT_ENGINE_MASTER_R', G: 'PUMP_GR3', X: 'PLT_FIRE_VALVE_R' }),
          btn('start', 'START', { G: 'ENG_START', X: 'PLT_ENG_START' }),
          tog('ignl', 'IGN L', ['MOTOR', 'NORM', 'IGN'], { A: 'ENGINE_OPER_L', P: 'PLT_THROTTLE_IGNITION_L:x,0,1' }),
          tog('ignr', 'IGN R', ['MOTOR', 'NORM', 'IGN'], { A: 'ENGINE_OPER_R', P: 'PLT_THROTTLE_IGNITION_R:x,0,1' }),
        ] },
      ],
      [
        { id: 'fuel', name: 'Fuel', cols: 7, items: [
          tog('tankwing', 'WING TANKS', ['STOP', 'NORM', 'ORIDE'], { H: 'EXT_WNG_TANK_SW', V: 'EXT_FUEL_TRANS_SW:0,0,1', A: 'FSCP_EXT_TANKS_WING:0,1,1', P: 'PLT_FUEL_EXTERNAL_TANKS_FEED' }),
          tog('tankctr', 'CTR TANK', ['STOP', 'NORM', 'ORIDE'], { H: 'EXT_CNT_TANK_SW', A: 'FSCP_EXT_TANKS_FUS:0,1,1', X: 'PLT_EXT_TANKS:0,1,1' }),
          tog('dump', 'FUEL DUMP', ['OFF', 'ON'], { H: 'FUEL_DUMP_SW', P: 'PLT_FUEL_WING_FUEL_DUMP' }),
          tog('probe', 'REFUEL', ['CLOSE', 'OPEN', 'EMERG'], { H: 'PROBE_SW:1,0,2', V: 'AIR_REFUEL_SW:0,1,1', A: 'FSCP_RCVR_LEVER:0,1,1', P: 'PLT_FUEL_AIR_REFUEL:0,1,1', rest: 0 }),
          rot('feed', 'FEED', ['OFF', 'NORM', 'AFT', 'FWD'], { V: 'ENGINE_FEED_KNB', A: 'FSCP_CROSSFEED:0,0,1,1' }),
          tog('pumps', 'BOOST PUMPS', ['OFF', 'ON'], { A: 'FSCP_BOOST_MAIN_L + FSCP_BOOST_MAIN_R + FSCP_BOOST_WING_L + FSCP_BOOST_WING_R', G: 'DRN_PUMP', X: 'PLT_PUMP_TANK1 + PLT_PUMP_TANK2 + PLT_PUMP_TANK4 + PLT_PUMP_TANK5' }),
        ] },
        { id: 'fcs', name: 'Flight controls', cols: 7, items: [
          tog('saspitch', 'PITCH AUG', ['OFF', 'ON'], { A: 'SASP_PITCH_SAS_L + SASP_PITCH_SAS_R', P: 'PLT_AFCS_STAB_AUG_PITCH', G: 'SAU_PITCH_PWR' }),
          tog('sasroll', 'ROLL AUG', ['OFF', 'ON'], { P: 'PLT_AFCS_STAB_AUG_ROLL', G: 'SAU_PWR' }),
          tog('sasyaw', 'YAW AUG', ['OFF', 'ON'], { A: 'SASP_YAW_SAS_L + SASP_YAW_SAS_R', P: 'PLT_AFCS_STAB_AUG_YAW', X: 'PLT_PEDAL_DAMPER' }),
          tog('backup', 'FCS BACKUP', ['NORM', 'BACKUP'], { H: 'GAIN_SWITCH', V: 'DIGI_BAK_SW', A: 'EFCP_MRFCS:1,0', P: 'PLT_CONTROLS_SLATS_OVERRIDE', G: 'ARU_MODE', guard: { H: 'GAIN_SWITCH_COVER', P: 'PLT_CONTROLS_SLATS_OVERRIDE_COVER' } }),
          btn('fcsreset', 'FCS RESET', { H: 'FCS_RESET_BTN', V: 'FLCS_RESET_SW', G: 'SAU_RST' }),
          btn('totrim', 'T/O TRIM', { H: 'TO_TRIM_BTN', A: 'SASP_TO_TRIM' }),
          enc('yawtrim', 'YAW TRIM', { H: 'RUD_TRIM', V: 'YAW_TRIM', A: 'SASP_YAW_TRIM', P: 'PLT_CONTROLS_RUDDER_TRIM' }),
        ] },
      ],
      [
        { id: 'autopilot', name: 'Autopilot', cols: 3, items: [
          btn('apengage', 'ENGAGE', { A: 'LASTE_AP_TOGGLE', G: 'SAU_STAB', H: 'UFC_AP' }),
          tog('apmode', 'MODE', ['STEER', 'OFF', 'HDG'], { V: 'AP_ROLL_SW', A: 'LASTE_AP_MODE', P: 'PLT_AFCS_AUTOPILOT:1,0,1' }),
          tog('apalt', 'ALTITUDE', ['ATT', 'OFF', 'ALT'], { V: 'AP_PITCH_SW', P: 'PLT_AFCS_ALT_HOLD:0,0,1' }),
        ] },
        { id: 'extlight', name: 'Outside lights', cols: 5, items: [
          tog('extmaster', 'MASTER', ['OFF', 'ON'], { H: 'THROTTLE_EXT_L_SW', V: 'MASTER_LIGHT_SW:0,4', X: 'PLT_TIP_L_SW' }),
          tog('position', 'POSITION', ['DIM', 'OFF', 'BRIGHT'], { V: 'POS_WING_TAIL_LIGHT_SW:2,1,0 + POS_FUSELAGE_LIGHT_SW:2,1,0', A: 'LCP_POSITION', G: 'NAV_LIGHTS:1,0,3', X: 'PLT_NAV_L_SW:2,1,0', H: 'POSITION_DIMMER:20000,0,65535' }),
          knob('formation', 'FORMATION', { H: 'FORMATION_DIMMER', V: 'FORM_LIGHT_KNB', A: 'LCP_FORMATION', P: 'PLT_EXT_LIGHT_FORMATION_BRIGHTNESS' }),
          tog('strobe', 'STROBE', ['OFF', 'ON'], { H: 'STROBE_SW:1,2', V: 'ANTI_COLL_LIGHT_KNB:0,1', A: 'LCP_ANTICOLLISION', X: 'PLT_STROBE_L_SW' }),
        ] },
        { id: 'comm', name: 'Radios', cols: 6, items: [
          enc('ch1', 'CHANNEL 1', { H: 'UFC_COMM1_CHANNEL_SELECT', V: 'UHF_CHAN_KNB', A: 'UHF_PRESET_SEL', P: 'PLT_ARC_164_COMM_CHANNEL', G: 'RAD_CHAN', X: 'PLT_R828_CHAN' }),
          enc('ch2', 'CHANNEL 2', { H: 'UFC_COMM2_CHANNEL_SELECT', A: 'VHFAM_PRESET', P: 'PLT_ARC_164_AUX_CHANNEL', G: 'RSBN_CHAN' }),
          knob('vol1', 'VOLUME 1', { H: 'UFC_COMM1_VOL', V: 'COMM1_PWR_KNB', A: 'UHF_VOL', P: 'PLT_ARC_164_VOLUME', G: 'RAD_VOL', X: 'PLT_R828_VOL' }),
          knob('vol2', 'VOLUME 2', { H: 'UFC_COMM2_VOL', V: 'COMM2_PWR_KNB', A: 'VHFAM_VOL', P: 'PLT_ARC_164_AUX_VOLUME', G: 'RSBN_VOL', X: 'PLT_JADRO_VOL' }),
          knob('voltone', 'RWR TONE', { H: 'COM_RWR', V: 'THREAT_KNB', A: 'CMSC_RWR_VOL', P: 'PLT_RWR_AUDIO_VOLUME', G: 'SPO_VOL' }),
          tog('squelch', 'SQUELCH', ['OFF', 'ON'], { V: 'UHF_SQUELCH_SW', A: 'UHF_SQUELCH', P: 'PLT_ARC_164_SQUELCH', G: 'RAD_SQL', X: 'PLT_R828_SQUELCH' }),
        ] },
      ],
      [
        { id: 'oxygen', name: 'Oxygen', cols: 4, items: [
          tog('oxysupply', 'SUPPLY', ['OFF', 'ON'], { H: 'OBOGS_SW', V: 'OXY_SUPPLY_LVR:2,1', A: 'OXY_SUPPLY', P: 'PLT_O2_SUPPLY', G: 'MIX_O2' }),
          tog('oxymix', 'DILUTER', ['NORM', '100%'], { V: 'OXY_DILUTER_LVR', A: 'OXY_DILUTER', P: 'PLT_O2_MIXTURE', G: 'EMR_O2' }),
          tog('oxyemer', 'FLOW', ['TEST', 'NORM', 'EMERG'], { V: 'OXY_EMERG_LVR:2,1,0', A: 'OXY_EMERGENCY:2,1,0', P: 'PLT_O2_MODE' }),
          knob('oxyflow', 'O2 FLOW', { H: 'OXY_FLOW' }),
        ] },
        { id: 'fire', name: 'Fire', cols: 5, items: [
          btn('fire1', 'FIRE L', { H: 'LEFT_FIRE_BTN', A: 'FIRE_LENG_PULL', G: 'FIRE_EXT', X: 'PLT_FIRE_EX_ENG_L1', guard: { H: 'LEFT_FIRE_BTN_COVER + RIGHT_FIRE_BTN_COVER', G: 'FIRE_EXT_CVR' } }),
          btn('fire2', 'FIRE R', { H: 'RIGHT_FIRE_BTN', A: 'FIRE_RENG_PULL', X: 'PLT_FIRE_EX_ENG_R1' }),
          btn('fireapu', 'FIRE APU', { H: 'APU_FIRE_BTN', A: 'FIRE_APU_PULL', X: 'PLT_FIRE_EX_APU1' }),
          btn('extinguish', 'EXTINGUISH', { H: 'FIRE_EXT_BTN', A: 'FIRE_EXT_DISCH:1,0' }),
          btn('firetest', 'FIRE TEST', { H: 'FIRE_TEST_SW:1,2', V: 'FIRE_OHEAT_DETECT_BTN', A: 'ALCP_FDBA_TEST', P: 'PLT_ENGINE_FIRE_TEST' }),
        ] },
        { id: 'seat', name: 'Canopy, seat', cols: 5, items: [
          tog('canopy', 'CANOPY', ['OPEN', 'HOLD', 'CLOSE'], { H: 'CANOPY_SW', V: 'CANOPY_SW', A: 'CANOPY_OPEN:2,1,0', P: 'PLT_CANOPY_CONTROL:1,x,0', G: 'CAN_OPN:1,0,0 + CAN_CLS:0,0,1' }),
          pull('canopyjett', 'CANOPY JETT', { H: 'CANOPY_JETT_HANDLE_UNLOCK + CANOPY_JETT_HANDLE_PULL', V: 'CANOPY_JETT_THANDLE', A: 'CANOPY_JTSN', P: 'PLT_CANOPY_EMERGENCY_RELEASE', G: 'CAN_EMR_REL' }),
          tog('seatarm', 'SEAT', ['SAFE', 'ARMED'], { H: 'EJECTION_SEAT_ARMED', V: 'SEAT_EJECT_SAFE', A: 'SEAT_ARM:1,0' }),
          tog('seatheight', 'SEAT HEIGHT', ['UP', 'HOLD', 'DOWN'], { H: 'SEAT_HEIGHT_SW', V: 'SEAT_ADJ', A: 'SEAT_ADJUST:2,1,0', P: 'PLT_SEAT_ADJUST' }),
        ] },
      ],
    ] },
    { slot: 'F', name: 'FRONT', where: 'Front panel: gear, weapons, keypad, sight, warning lamps', title: 'FRONT MODULE', shelves: [
      [
        { id: 'warn', name: 'Warning lamps', cols: 13, items: [
          lamp('lgearl', 'GEAR L', '#4be06a', { H: 'FLP_LG_LEFT_GEAR_LT', V: 'LIGHT_GEAR_L', A: 'GEAR_L_SAFE', G: 'GEAR_LEFT_DOWN' }),
          lamp('lgearn', 'GEAR N', '#4be06a', { H: 'FLP_LG_NOSE_GEAR_LT', V: 'LIGHT_GEAR_N', A: 'GEAR_N_SAFE', G: 'GEAR_NOSE_DOWN' }),
          lamp('lgearr', 'GEAR R', '#4be06a', { H: 'FLP_LG_RIGHT_GEAR_LT', V: 'LIGHT_GEAR_R', A: 'GEAR_R_SAFE', G: 'GEAR_RIGHT_DOWN' }),
          lamp('lgearwarn', 'GEAR|WARN', '#ff4a3d', { H: 'LANDING_GEAR_HANDLE_LT', V: 'LIGHT_GEAR_WARN', A: 'HANDLE_GEAR_WARNING', P: 'PLT_GEAR_LEVER_LIGHT', G: 'CHK_GEAR_LIGHT' }),
          lamp('lcaution', 'MASTER|CAUTION', '#ffb21e', { H: 'MASTER_CAUTION_LT', V: 'LIGHT_MASTER_CAUTION', A: 'MASTER_CAUTION', P: 'PLT_WCA_MASTER_CAUTION', G: 'MASTER_CAUTION' }),
          lamp('lfire1', 'FIRE L', '#ff4a3d', { H: 'FIRE_LEFT_LT', V: 'LIGHT_ENG_FIRE', A: 'L_ENG_FIRE', P: 'PLT_WCA_FIRE_L', G: 'FIRE_LIGHT' }),
          lamp('lfire2', 'FIRE R', '#ff4a3d', { H: 'FIRE_RIGHT_LT', A: 'R_ENG_FIRE', P: 'PLT_WCA_FIRE_R' }),
          lamp('laoahigh', 'AOA|SLOW', '#ff4a3d', { H: 'AOA_INDEXER_HIGH', V: 'LIGHT_AOA_UP', A: 'AOA_INDEXER_HIGH', P: 'PLT_AOA_INDEXER_LEFT_TOP', G: 'AOA_WARN_LGHT' }),
          lamp('laoaok', 'AOA|OK', '#ffb21e', { H: 'AOA_INDEXER_NORMAL', V: 'LIGHT_AOA_MID', A: 'AOA_INDEXER_NORMAL', P: 'PLT_AOA_INDEXER_LEFT_MID' }),
          lamp('laoalow', 'AOA|FAST', '#4be06a', { H: 'AOA_INDEXER_LOW', V: 'LIGHT_AOA_DN', A: 'AOA_INDEXER_LOW', P: 'PLT_AOA_INDEXER_LEFT_LOW' }),
          lamp('lhook', 'HOOK', '#ffb21e', { H: 'ARRESTING_HOOK_LT', V: 'LIGHT_HOOK', P: 'PLT_WCA_HOOK_DOWN' }),
          lamp('lcanopy', 'CANOPY', '#ff4a3d', { V: 'LIGHT_CANOPY', A: 'CANOPY_UNLOCKED', P: 'PLT_WCA_CANOPY_UNLOCKED', G: 'CAN_WARN_LIGHT' }),
          lamp('llock', 'LOCK|SHOOT', '#4be06a', { H: 'LS_LOCK', P: 'PLT_WPN_SHOOT_CANOPY_C', G: 'ASP_LOCK_LIGHT' }),
        ] },
      ],
      [
        { id: 'gear', name: 'Gear, flaps, brakes', cols: 13, items: [
          tog('gear', 'LANDING GEAR', ['DOWN', 'UP'], { H: 'GEAR_LEVER', V: 'GEAR_HANDLE', A: 'GEAR_LEVER', P: 'PLT_GEAR_LEVER', G: 'GEAR_LVR:0,2', X: 'PLT_GEAR_LVR', lever: true, hold: true, note: 'A microswitch at each end; between them the last one counts.' }),
          btn('downlock', 'DOWNLOCK', { H: 'GEAR_DOWNLOCK_OVERRIDE_BTN', V: 'DN_LOCK_BTN', A: 'DOWNLOCK_OVERRIDE', G: 'GEAR_LOCK', X: 'PLT_GEAR_LVR_LOCK' }),
          btn('horn', 'HORN OFF', { H: 'GEAR_SILENCE_BTN', V: 'HORN_SILENCE_BTN', A: 'GEAR_HORN_SILENCE', X: 'PLT_FIRE_ALARM_OFF' }),
          pull('gearemer', 'GEAR EMERG', { H: 'EMERGENCY_GEAR_ROTATE', V: 'GEAR_ALT_HANDLE', A: 'AUX_GEAR', P: 'PLT_GEAR_LEVER_EMERGENCY', G: 'EM_GEAR_REL:0,65535', X: 'PLT_EMERG_GEAR_LVR' }),
          tog('flaps', 'FLAPS', ['UP', 'HALF', 'FULL'], { H: 'FLAP_SW', V: 'ALT_FLAPS_SW:0,1,1', A: 'FLAPS_SWITCH:2,1,0', P: 'PLT_CONTROLS_FLAPS_SLATS', G: 'FLAPS_NEUT:1,0,0 + FLAPS_TO:0,1,0 + FLAPS_LDG:0,0,1', rest: 0 }),
          tog('hook', 'HOOK', ['UP', 'DOWN'], { H: 'HOOK_LEVER', V: 'HOOK_SW', P: 'PLT_GEAR_ARRESTING_HOOK' }),
          tog('landlight', 'LIGHTS', ['TAXI', 'OFF', 'LAND'], { H: 'LDG_TAXI_SW:1,0,1', V: 'LAND_TAXI_LIGHT_SW:2,1,0', A: 'LANDING_LIGHTS', P: 'PLT_EXT_LIGHT_TAXI_LAND', G: 'LND_LIGHT:1,0,2', X: 'PLT_TAXI_L_SW:1,0,0 + PLT_LND_L_SW:1,1,0' }),
          tog('antiskid', 'ANTI-SKID', ['OFF', 'ON'], { H: 'ANTI_SKID_SW', V: 'ANTI_SKID_SW:2,1', A: 'ANTI_SKID_SWITCH', P: 'PLT_GEAR_ANTI_SKID', G: 'ABS_ON' }),
          pull('parkbrake', 'PARK BRAKE', { H: 'EMERGENCY_PARKING_BRAKE_PULL', V: 'ANTI_SKID_SW:x,0', A: 'EMER_BRAKE', P: 'PLT_GEAR_BRAKES_EMERGENCY:0,65535', G: 'EM_BRK', X: 'PLT_BRAKE_PARK' }),
          pull('chute', 'CHUTE', { P: 'PLT_GEAR_DRAG_CHUTE', G: 'CHUTE_REL' }),
          tog('launchbar', 'LAUNCH BAR', ['UP', 'DOWN'], { H: 'LAUNCH_BAR_SW' }),
          tog('wingfold', 'WING FOLD', ['FOLD', 'HOLD', 'SPREAD'], { H: 'WING_FOLD_ROTATE' }),
        ] },
      ],
      [
        { id: 'arms', name: 'Weapons', cols: 8, items: [
          tog('master', 'MASTER ARM', ['SIM', 'SAFE', 'ARM'], { H: 'MASTER_ARM_SW:0,0,1', V: 'MASTER_ARM_SW:2,1,0', A: 'AHCP_MASTER_ARM', P: 'PLT_WPN_MASTER_ARM:0,0,1', G: 'MSL_LNCH:0,0,1' }),
          tog('laser', 'LASER', ['SIM', 'SAFE', 'ARM'], { H: 'LTD_R_SW:0,0,1', V: 'LASER_ARM_SW:0,0,1', A: 'AHCP_LASER_ARM' }),
          tog('gun', 'GUN', ['SAFE', 'ARM'], { A: 'AHCP_GUNPAC:1,2', G: 'GUN_PWR' }),
          btn('modeaa', 'A/A', { H: 'MASTER_MODE_AA', V: 'ICP_AA_MODE_BTN', G: 'MODE_AA_AG:1,0', red: true }),
          btn('modeag', 'A/G', { H: 'MASTER_MODE_AG', V: 'ICP_AG_MODE_BTN', G: 'MODE_AA_AG:0,1' }),
          enc('weapon', 'WEAPON', { P: 'PLT_WPN_WEAPON_SELECT', G: 'WPN_SEL' }),
          btn('emerjett', 'EMERG JETT', { H: 'EMER_JETT_BTN', V: 'EMERG_STORE_JETT', A: 'EXT_STORES_JETTISON', P: 'PLT_WPN_STORES_EMERGENCY_RELEASE', G: 'WING_DRP_TKS', X: 'PLT_CARGO_EMERG', red: true, guard: { G: 'WING_DRP_TKS_CVR', X: 'PLT_CARGO_EMERG_CV' } }),
          btn('seljett', 'SEL JETT', { H: 'SEL_JETT_BTN', P: 'PLT_WPN_JETTISON_PUSH', G: 'OBD_PYL_JET' }),
        ] },
        { id: 'defence', name: 'Defence', cols: 5, items: [
          rot('cmds', 'DISPENSER', ['OFF', 'STBY', 'MAN', 'SEMI', 'AUTO'], { V: 'CMDS_MODE_KNB:0,1,2,3,4', A: 'CMSP_MODE', H: 'CMSD_DISPENSE_SW:2,2,1,1,0' }),
          tog('ecm', 'JAMMER', ['OFF', 'STBY', 'ON'], { H: 'ECM_MODE_SW:4,3,0', V: 'ECM_PW_SW', A: 'CMSP_JMR', rest: 0 }),
          tog('rwr', 'RWR', ['OFF', 'ON'], { H: 'RWR_POWER_BTN', V: 'RWR_PWR_BTN', A: 'CMSP_RWR:0,1', P: 'PLT_RWR_SYSTEM_POWER', G: 'SPO_PWR' }),
          tog('jett', 'CM JETT', ['OFF', 'ON'], { V: 'CMDS_JETT_SW', A: 'CMSP_JTSN', H: 'CMSD_JET_SEL_BTN' }),
        ] },
      ],
      [
        { id: 'ufc', name: 'Keypad (UFC, ICP)', cols: 10, items: [
          ...keys.map(n => btn(`key${n}`, String(n), { H: `UFC_${n}`, V: `ICP_BTN_${n}`, A: `UFC_${n === 0 ? 10 : n}` })),
          btn('keyent', 'ENTER', { H: 'UFC_ENT', V: 'ICP_ENTR_BTN', A: 'UFC_ENT' }),
          btn('keyclr', 'CLEAR', { H: 'UFC_CLR', V: 'ICP_RCL_BTN', A: 'UFC_CLR' }),
          btn('keycom1', 'COM 1', { V: 'ICP_COM1_BTN', A: 'UFC_COM1', H: 'UFC_COMM1_PULL' }),
          btn('keycom2', 'COM 2', { V: 'ICP_COM2_BTN', A: 'UFC_COM2', H: 'UFC_COMM2_PULL' }),
          btn('keyiff', 'IFF', { H: 'UFC_IFF', V: 'ICP_IFF_BTN', A: 'UFC_IFF' }),
          btn('keylist', 'LIST, TCN', { H: 'UFC_TCN', V: 'ICP_LIST_BTN', A: 'UFC_FUNC' }),
          btn('keyils', 'ILS, WX', { H: 'UFC_ILS', V: 'ICP_WX_BTN', A: 'UFC_HACK' }),
          btn('keydl', 'D/L, F-ACK', { H: 'UFC_DL', V: 'F_ACK_BTN', A: 'UFC_MK' }),
          tog('datasw', 'DATA', ['UP', 'OFF', 'DOWN'], { V: 'ICP_DATA_UP_DN_SW:2,1,0', A: 'UFC_DATA:2,1,0' }),
          tog('seqsw', 'STEER', ['UP', 'OFF', 'DOWN'], { V: 'ICP_DED_SW:2,1,0', A: 'UFC_STEER:2,1,0' }),
        ] },
        { id: 'hud', name: 'Sight, HUD', cols: 3, items: [
          knob('hudbright', 'BRIGHT', { H: 'HUD_SYM_BRT', V: 'ICP_HUD_BRT_KNB', P: 'PLT_HUD_BRIGHTNESS', G: 'PPR_BRT', X: 'PLT_ASP17_GRID_BRIGHT_ADJ' }),
          knob('huddepr', 'DEPRESS', { V: 'ICP_RETICLE_DEPRESS_KNB', P: 'PLT_HUD_DEPRESSION', G: 'INT_ANGLE', X: 'PLT_ASP17_VERTICAL_ADJ', H: 'HUD_BLACK_LVL' }),
          tog('hudmode', 'SYMBOLS', ['NORM', 'REJ 1', 'REJ 2'], { H: 'HUD_SYM_REJ_SW', V: 'HUD_SCALES_SW', A: 'AHCP_HUD_MODE:1,1,0', G: 'SIGHT_PPR:1,0,0', rest: 0 }),
          tog('hudalt', 'ALTITUDE', ['RADAR', 'BARO', 'AUTO'], { H: 'HUD_ALT_SW:0,1,1', V: 'HUD_ALT_SW', A: 'AHCP_ALT_SCE:0,2,1' }),
          tog('hudday', 'DAY, NIGHT', ['DAY', 'NIGHT'], { H: 'HUD_SYM_BRT_SELECT', V: 'HUD_BRT_SW:0,2', A: 'AHCP_HUD_DAYNIGHT:1,0' }),
        ] },
      ],
      [
        { id: 'dials', name: 'Instrument knobs', cols: 9, items: [
          enc('altset', 'ALTIMETER', { H: 'STBY_PRESS_ALT', V: 'ALT_BARO_SET_KNB', A: 'ALT_SET_PRESSURE', P: 'PLT_BARO_PRESSURE_KNOB', G: 'ALT_PRESS', X: 'PLT_ALT_PRESS' }),
          enc('course', 'COURSE', { V: 'EHSI_CRS_SET_KNB', A: 'HSI_CRS_KNOB', P: 'PLT_HSI_COURSE_SET', G: 'NPP_CRS', H: 'LEFT_DDI_CRS_SW', X: 'PLT_GREB_CRS_SET' }),
          enc('heading', 'HEADING', { V: 'EHSI_HDG_SET_KNB', A: 'HSI_HDG_KNOB', P: 'PLT_HSI_HEADING_SET', H: 'LEFT_DDI_HDG_SW' }),
          enc('radalt', 'RADAR ALT', { H: 'RADALT_HEIGHT', P: 'PLT_RADAR_ALT_MOVE_BUG', G: 'ALT_WARN' }),
          enc('attitude', 'ATTITUDE', { H: 'SAI_SET', V: 'SAI_PITCH_TRIM', A: 'SAI_PITCH_TRIM', P: 'PLT_SAI_TRIM', G: 'KPP_SET', pull: { H: 'SAI_CAGE', V: 'SAI_CAGE', A: 'SAI_CAGE', P: 'PLT_SAI_CAGE', G: 'KPP_CGE' } }),
          btn('gmeter', 'G RESET', { A: 'ACCEL_PTS', P: 'PLT_ACCELEROMETER_RESET', G: 'ACC_RESET', X: 'PLT_RESET_G' }),
          btn('caution', 'CAUTION|RESET', { H: 'MASTER_CAUTION_RESET_SW', V: 'MASTER_CAUTION', A: 'UFC_MASTER_CAUTION', P: 'PLT_WCA_MASTER_CAUTION_RESET', G: 'MASTER_WARN_LIGHT_TEST' }),
          tog('fuelqty', 'FUEL QTY', ['NORM', 'INT', 'EXT'], { V: 'FUEL_QTY_SEL_KNB:0,2,3', A: 'FQIS_SELECT:1,0,3', X: 'PLT_FUEL_METER_KNB:1,2,3', rest: 0 }),
        ] },
      ],
    ] },
    { slot: 'R', name: 'RIGHT', where: 'Right console: electrics, air, cockpit lights, sensors, navigation', title: 'RIGHT MODULE  ·  seen from the seat', forward: 'start', shelves: [
      [
        { id: 'elec', name: 'Electrics', cols: 6, items: [
          tog('battery', 'BATTERY', ['OFF', 'ON', 'ORIDE'], { H: 'BATTERY_SW:1,0,2', V: 'MAIN_PWR_SW:2,0,1', A: 'EPP_BATTERY_PWR:0,1,1', G: 'BAT_PWR:0,1,1', X: 'PLT_D_BATT_L:0,1,1 + PLT_D_BATT_R:0,1,1', rest: 0 }),
          tog('gen1', 'GEN L', ['OFF', 'ON'], { H: 'L_GEN_SW', A: 'EPP_AC_GEN_PWR_L', P: 'PLT_ELECTRICS_GENERATOR_L:1,2', G: 'DC_GEN', X: 'PLT_A_GEN_L' }),
          tog('gen2', 'GEN R', ['OFF', 'ON'], { H: 'R_GEN_SW', A: 'EPP_AC_GEN_PWR_R', P: 'PLT_ELECTRICS_GENERATOR_R:1,2', G: 'AC_GEN', X: 'PLT_A_GEN_R' }),
          tog('apugen', 'APU GEN', ['OFF', 'ON'], { A: 'EPP_APU_GEN_PWR', X: 'PLT_D_APU', V: 'EPU_SW:1,0', G: 'PO7501' }),
          tog('inverter', 'INVERTER', ['TEST', 'OFF', 'ON'], { A: 'EPP_INVERTER', G: 'PO7502:x,0,1', X: 'PLT_A_INVERT_115:x,0,1' }),
          tog('extpower', 'EXT POWER', ['RESET', 'NORM', 'OFF'], { H: 'EXT_PWR_SW', X: 'PLT_D_GROUND_PW:x,1,0' }),
        ] },
        { id: 'air', name: 'Air and heat', cols: 8, items: [
          rot('bleed', 'AIR SOURCE', ['OFF', 'NORM', 'ALT 1', 'ALT 2'], { H: 'BLEED_AIR_KNOB:3,1,0,2', V: 'AIR_SOURCE_KNOB', A: 'ENVCP_BLEED_AIR:0,1,1,1', G: 'CPT_AIR_CND', X: 'PLT_AC_MODE:1,0,2,2' }),
          tog('cabinpress', 'CABIN PRESS', ['RAM', 'NORM', 'DUMP'], { H: 'CABIN_PRESS_SW:2,0,1', A: 'ENVCP_TEMP_PRESS', G: 'CAB_PRES:0,1,0', X: 'PLT_CABIN_UNSEAL:0,0,1' }),
          knob('cabintemp', 'TEMP', { H: 'CABIN_TEMP', V: 'TEMP_KNB', A: 'ENVCP_TEMP_LEVEL', X: 'PLT_AC_TEMP' }),
          tog('engheat', 'ENG HEAT', ['TEST', 'OFF', 'ON'], { H: 'ENG_ANTIICE_SW:2,1,0', V: 'ENG_ANTI_ICE:1,2,0', X: 'PLT_DEICER_ENG_L:0,0,1 + PLT_DEICER_ENG_R:0,0,1' }),
          tog('pitot', 'PITOT', ['OFF', 'ON'], { H: 'PITOT_HEAT_SW', V: 'PROBE_HEAT_SW:1,0', A: 'ENVCP_PITOT_HEAT', P: 'PLT_PITOT_HEAT', G: 'PIT_HEAT_MAIN + PIT_HEAT_AUX', X: 'PLT_HEAT_L_PPD + PLT_HEAT_R_PPD' }),
          tog('windshield', 'WINDSHIELD', ['ICE', 'OFF', 'RAIN'], { H: 'WSHIELD_ANTI_ICE_SW', A: 'ENVCP_WRRW', G: 'CAN_ANTI_ICE:1,0,0', X: 'PLT_DEICER_WSHIELD' }),
          knob('defog', 'DEFOG', { H: 'DEFOG_HANDLE', V: 'DEFOG_LEVER', A: 'ENVCP_CANOPY_DEFOG', G: 'CAN_VENT' }),
        ] },
      ],
      [
        { id: 'inlight', name: 'Cockpit lights', cols: 7, items: [
          light('modulelight', 'CONSOLES', { H: 'CONSOLES_DIMMER', V: 'PRI_CONSOLES_BRT_KNB', A: 'LCP_CONSOLE', G: 'TXT_LIGHT', X: 'PLT_TRANSFROM_BUILTIN' }),
          knob('instlight', 'INSTRUMENTS', { H: 'INST_PNL_DIMMER', V: 'PRI_INST_PNL_BRT_KNB', A: 'LCP_FLIGHT_INST', G: 'GAUGE_LIGHT', X: 'PLT_TRANSFROM_1_L' }),
          knob('flood', 'FLOOD', { H: 'FLOOD_DIMMER', V: 'FLOOD_INST_PNL_BRT_KNB', A: 'LCP_FLOOD', G: 'RED_LIGHT' }),
          knob('warndim', 'WARN DIM', { H: 'WARN_CAUTION_DIMMER', V: 'RWR_IND_DIM_KNB', A: 'ALCP_RSIL', G: 'MAIN_WARN_LIGHTS_BRT' }),
          tog('daynight', 'MODE', ['NVG', 'NIGHT', 'DAY'], { H: 'COCKKPIT_LIGHT_MODE_SW', V: 'MAL_IND_LTS_BRT_SW:2,1,0', A: 'ALCP_NVIS_LTS', X: 'PLT_DAY_NIGHT_SW:x,0,1' }),
          btn('lamptest', 'LAMP TEST', { H: 'LIGHTS_TEST_SW', V: 'MAL_IND_LTS_TEST', A: 'LAMP_TEST_BTN', P: 'PLT_WCA_WARN_LIGHT_TEST:1,2', G: 'MAIN_WARN_LIGHT_TEST', X: 'PLT_WARN_L_TEST' }),
        ] },
        { id: 'sensors', name: 'Sensors', cols: 6, items: [
          rot('radar', 'RADAR', ['OFF', 'STBY', 'ON', 'EMERG'], { H: 'RADAR_SW', V: 'FCR_PWR_SW:0,0,1,1', G: 'RADAR_PWR:2,1,0,0' }),
          tog('pod', 'FLIR, POD', ['OFF', 'STBY', 'ON'], { H: 'FLIR_SW:2,1,0', V: 'HDPT_SW_R:0,0,1', A: 'AHCP_TGP:0,0,1', rest: 0 }),
          tog('pod2', 'POD LEFT', ['OFF', 'ON'], { H: 'LST_NFLR_SW', V: 'HDPT_SW_L', A: 'AHCP_JTRS' }),
          tog('ralt', 'RADAR ALT', ['OFF', 'STBY', 'ON'], { V: 'RDR_ALT_PWR_SW:2,1,0', A: 'LASTE_RDR_ALTM:0,0,1', G: 'RALT_PWR:0,0,1', rest: 0 }),
          tog('hmd', 'HELMET', ['OFF', 'ON'], { H: 'HMD_OFF_BRT:0,50000', V: 'HMCS_INT_KNB:0,50000', A: 'A102_HMCS_PW:1,2' }),
        ] },
      ],
      [
        { id: 'nav', name: 'Navigation', cols: 8, items: [
          rot('ins', 'INS', ['OFF', 'STORE', 'ALIGN', 'NAV', 'IFA', 'ATT'], { H: 'INS_SW:0,1,2,3,4,5', V: 'INS_KNB:0,1,2,3,5,6', A: 'AAP_EGIPWR:0,1,1,1,1,1', G: 'GYRO_1:0,1,1,1,1,1 + GYRO_2:0,1,1,1,1,1' }),
          rot('tacan', 'TACAN', ['OFF', 'REC', 'T/R', 'A/A R', 'A/A TR'], { A: 'TACAN_MODE', P: 'PLT_TACAN_MODE' }),
          enc('tcntens', 'TCN TENS', { A: 'TACAN_10', P: 'PLT_TACAN_SET_TENS', G: 'PRMG_CHAN' }),
          enc('tcnones', 'TCN ONES', { A: 'TACAN_1', P: 'PLT_TACAN_SET_ONES' }),
          tog('tcnxy', 'TCN X, Y', ['X', 'Y'], { A: 'TACAN_XY', P: 'PLT_TACAN_SET_XY' }),
          knob('tcnvol', 'TCN VOL', { H: 'COM_TACAN', V: 'TACAN_KNB', A: 'TACAN_VOL', P: 'PLT_TACAN_VOLUME' }),
        ] },
        { id: 'iff', name: 'IFF', cols: 5, items: [
          rot('iffmaster', 'MASTER', ['OFF', 'STBY', 'LOW', 'NORM', 'EMER'], { V: 'IFF_MASTER_KNB', A: 'IFF_MASTER', P: 'PLT_IFF_MASTER', H: 'COM_IFF_MASTER_SW:x,0,0,0,1', G: 'SRZO_PWR:0,1,1,1,1', X: 'PLT_IFF_PW:0,1,1,1,1' }),
          tog('iffm4', 'MODE 4', ['OFF', 'ON'], { H: 'COM_IFF_MODE4_SW:2,0', V: 'IFF_M4_REPLY_SW:0,1', A: 'IFF_ON_OUT', P: 'PLT_IFF_M4', G: 'SOD_PWR' }),
          btn('ident', 'IDENT', { V: 'IFF_ID_BTN', A: 'IFF_MIC_IDENT:1,2', P: 'PLT_IFF_IDENT:1,2', G: 'SOD_IDENT' }),
        ] },
      ],
      [
        { id: 'avionics', name: 'Avionics power', cols: 7, items: [
          tog('av1', 'COMPUTER', ['OFF', 'ON'], { V: 'MMC_PWR_SW', A: 'AHCP_CICU', H: 'AV_COOL_SW', G: 'SIGHT_PWR' }),
          tog('av2', 'STORES', ['OFF', 'ON'], { V: 'ST_STA_SW', G: 'INB_PYL_PWR + OBD_PYL_PWR' }),
          tog('av3', 'DISPLAYS', ['OFF', 'ON'], { V: 'MFD_SW', A: 'AAP_CDUPWR', G: 'NPP_PWR' }),
          tog('av4', 'UFC, IFFCC', ['OFF', 'ON'], { V: 'UFC_SW', A: 'AHCP_IFFCC:0,2', G: 'TRM_PWR' }),
          tog('av5', 'GPS, RADIO', ['OFF', 'ON'], { V: 'GPS_SW', G: 'RAD_PWR', X: 'PLT_R828_PW' }),
          tog('av6', 'DATA LINK', ['OFF', 'ON'], { V: 'DL_SW + MIDS_LVT_KNB:1,2', G: 'RSBN_PWR', X: 'PLT_DISS_PW' }),
          tog('av7', 'MAP, ADF', ['OFF', 'ON'], { V: 'MAP_SW', G: 'ARC_PWR', X: 'PLT_ARCU2_PW' }),
        ] },
        { id: 'hyd', name: 'Hydraulics', cols: 3, items: [
          tog('hyd', 'HYD ISOL', ['NORM', 'ORIDE'], { H: 'HYD_ISOLATE_OVERRIDE_SW', G: 'EMR_HYD_PUMP', X: 'PLT_MAIN_AUXHYD', guard: { X: 'PLT_MAIN_AUXHYD_CV' } }),
          tog('nws', 'NOSE WHEEL', ['OFF', 'ON'], { G: 'NW_BRK', P: 'PLT_STICK_NWS', H: 'STICK_N_WHEEL_SW' }),
        ] },
      ],
    ] },
  ],
};
