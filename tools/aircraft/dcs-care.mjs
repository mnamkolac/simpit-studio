// What the DCS test (npm run test:dcs) leaves alone in each aircraft, and what it only reads. The aircraft stands on the ground.
const gone = 'drops something for good', shoots = 'fires or releases weapons', cranks = 'would turn the engine', folds = 'moves the wings';
export const care = {
  'p-51d': {
    skip: { CANOPY_EMERGENCY_RELEASE_HANDLE: gone, LFT_PYLOD_SLVO: gone, RT_PYLOD_SLVO: gone, STARTER: cranks, PRIMER: 'puts fuel into the engine' },
    stands: { LANDING_GEAR_CONTR0L_HANDLE: 'DOWN' },
  },
  spitfirelfmkix: {
    skip: { BUTTON_BOMB: shoots, BUTTON_MG: shoots, BUTTON_CAN: shoots, BUTTON_LINKED: shoots, DROPTANK_JETT: gone, HATCH_JETTISON: gone, STARTER: cranks, BOOSTER: cranks, PRIMER_PULL: 'puts fuel into the engine', UC_EMER: 'blows the wheels down and can\'t be taken back', UC_DOWN_C: 'belongs to the undercarriage', IFF_0: 'blows up the IFF set', IFF_1: 'blows up the IFF set' },
    stands: { UC: 'DOWN' },
  },
  'p-47d': {
    skip: { CANOPY_JETT_SW: gone, JETT_STORES_L: gone, JETT_STORES_R: gone, JETT_STORES_B: gone, STICK_MG_TRIGGER: shoots, STICK_SEC_TRIGGER: shoots, STARTER_SW: cranks, PRIMER_PULL: 'puts fuel into the engine' },
    stands: { GEAR_LVR: 'DOWN' },
  },
  'f4u-1d': {
    skip: { CANOPY_JETTISON_HANDLES: gone, DROP_LEFT: gone, DROP_RIGHT: gone, ROCKETS_FIRE: shoots, PILOT_DISTRO_STARTER_SWITCH: cranks, PILOT_DISTRO_PRIMER_SWITCH: 'puts fuel into the engine', WING_FOLD: folds, WING_LOCK: folds },
    stands: { GEAR_BRAKE_HANDLE: 'DOWN' },
  },
  'bf-109k-4': {
    skip: { JETTISON_CANOPY: gone, ORD_EMG_DUMP: gone, FUEL_JETTISON: 'dumps fuel', MG_TRIGGER: shoots, CANNON_TRIGGER: shoots, BOMB_RLS: shoots, MK108_CHARGE: shoots, FLARE_GUN: shoots, FLARE_GUN_GN: shoots, FLARE_GUN_RD: shoots, FLARE_GUN_WH: shoots, FLARE_GUN_YE: shoots, STARTER_HNDL: cranks, FUEL_PRIMER_PUMP: 'puts fuel into the engine', LG_UP: 'would raise the landing gear', LG_DOWN: 'belongs to the landing gear', LG_EMG_RLS: 'unlocks the landing gear and can\'t be taken back' },
    stands: {},
  },
};
