# Checked facts

22 Dec 2026. "Checked" means read in the source named, or compiled. Nothing here has run on hardware.

## Versions to pin

| | Pin | Note |
|---|---|---|
| DCS-BIOS Arduino library | 0.3.13 | Latest, and what you have installed. In the Arduino registry as `DCS-BIOS` |
| Joystick library | Heironimus v2.1.1, from its GitHub tag | v1.1.0 is newer by date but is the old line. The registry's `Joystick` 1.0.0 is a different library: do not install that one |
| Arduino AVR core | 1.8.8 | You have 1.8.6. The tests use 1.8.8 |
| arduino-cli | 1.6.1 | In `.arduino/` with its own core and library, so your Arduino setup stays as it is |

## DCS-BIOS library 0.3.13 (read in its source)

- `Switch2Pos`, `Switch3Pos`, `SwitchMultiPos`, `RotaryEncoder` and `Potentiometer` read MCU pins only (`digitalRead`, `analogRead`). Own input classes can derive from `PollingInput` and send with `tryToSendDcsBiosMessage`.
- `Switch3Pos(msg, pinA, pinB)`: A closed = 0, B closed = 2, neither = 1. Debounce default 50 ms.
- `SwitchMultiPos` has **no debounce**, so it can't be used for ignition and the like.
- `RotarySyncingPotentiometer` does what the trims need: it compares a sensor with an exported value and sends steps.
- `LED(address, mask, pin)` and `Dimmer(address, pin)` drive MCU pins only; J30/J32 LEDs need our own output code.
- RS-485 slave on the 32U4 uses its UART (D0/D1) and works with `TXENABLE_PIN 7`.
- The slave needs `DCSBIOS_RS485_SLAVE_LARGE_BUFFER`. The normal buffer is 32 bytes and `CANOPY_EMERGENCY_RELEASE_HANDLE 1` is 34, so it would be sent garbled.
- On the 32U4, never define `DCSBIOS_DEFER_RS485_PROCESSING`: that slave version never empties the buffer.
- `DCSBIOS_DISABLE_SERVO` must be defined, or the sketch needs the Servo library.
- The master stops with an error on anything but a Mega 2560 or 1280. UART1 is TX 18 / RX 19, enable on pin 2.

## The RS-485 receiver is short of time (found in M3, on the simulated board)

The bus brings a byte every 40 µs, and the library handles it inside an interrupt that lets other interrupts in. If the last byte of a block takes longer than 40 µs in total, the board miscounts and stays silent for up to 0.1 s. Two things caused that, and `firmware/simpit.h` avoids both:

- Arduino's `Wire` library: its interrupt took up to 33 µs. We read the expanders without it, by waiting instead.
- One listener object per DCS value: up to 39 µs at the end of a frame. We use one listener for all values: 36 µs at most, with 4 values. Each further value adds about 1 µs, so keep it under about 7 values per board on the bus.

Sizes of the reference sketches: at most 10.8 of 28 KB flash and 0.6 of 2.5 KB RAM.

## Boards for DCS-BIOS (added in M4)

- The DCS-BIOS docs name ATmega328 boards (Uno, Nano, Pro Mini) and ATmega2560 boards (Mega). Pico and ESP32 only work through community workarounds, so they are not in the list.
- An ATmega328P or Mega on the bus uses serial port 0 (D0/D1), any pin for transmit enable. On its own USB cable it needs `DCSBIOS_IRQ_SERIAL`; a 32U4 needs `DCSBIOS_DEFAULT_SERIAL`.
- Pins, from core 1.8.8: Uno/Nano PWM 3, 5, 6, 9, 10, 11, I2C A4/A5; A6/A7 on the Nano are analog only. Mega PWM 2–13 and 44–46, I2C 20/21. Leonardo PWM 3, 5, 6, 9, 10, 11, 13, I2C 2/3.
- D13 carries the board's own LED, so we use it for outputs only (why it is poor as an input: from memory).
- MCP23017 pins (as in your KiCad netlist): 1–8 GPB0–7, 9 VDD, 10 VSS, 12 SCL, 13 SDA, 15–17 A0–A2, 18 RESET to 5 V, 21–28 GPA0–7. GPA7 and GPB7 must not be inputs. Up to eight chips, 0x20–0x27.

## Joystick (added in M4)

- Heironimus' library 2.1.1 and DCS-BIOS run in one sketch on one 32U4, over one USB cable: seen on the simulated board, for QUAD. Not tried on hardware.
- Up to 128 buttons. Windows' own test page shows only 32. An axis runs 0–32767 inside the sketch, because the library miscounts with 0–65535.
- Leo Bodnar's page (read 22 Dec 2026): each encoder pair is set to 1, 2 or 4 pulses per detent in their software, and a pair starts on an odd input (1+2, 3+4). BU0836X: 32 inputs, 8 axes. BBI-32 and BBI-64: 32 and 64 inputs, no axes. BU0836A: 8 axes and a 6×6 button matrix with diodes.
- DCS calls the inputs `JOY_BTN1`…, `JOY_X`…`JOY_RZ`, `JOY_SLIDER1/2`.
- Many two-position switches in DCS have only one binding, which flips at every press. The binding sheet marks them: they suit push buttons, not switches that stay closed.
- DCS has no binding at all for the flap lever's fixed positions, defroster, rocket counter, hot air and cold air.

## SimPanel28 (read in your KiCad project, rev A, 19 Dec 2026)

- A closed switch reads **0**. The inputs have no resistors on the board, so the firmware must switch on the chips' own pull-ups.
- Expander addresses: JP2 and JP3 open = 0x20/0x21, JP2 on = 0x22/0x23, JP3 on = 0x24/0x25, both on = 0x26/0x27.
- U2: SW1–7 on GPA0–6, SW8–14 on GPB0–6. U3: SW15–28 the same way. IND1–4 = U2 GPA7, U2 GPB7, U3 GPA7, U3 GPB7, on = high.
- **J21–J27 (XH, 3-way): pin 1 signal, 2 +5 V, 3 GND.** p51map says "5 V, signal, GND". Wire by the schematic.
- JP1 off and nothing in P3 before a USB cable goes in. On the bus: 5 V on P3, JP1 on, no USB.
- JP4 (termination) on the first and last board only.

## DCS-BIOS control lists (M5, read from the 47 lists installed here)

- One JSON file per aircraft in `Saved Games\DCS\Scripts\DCS-BIOS\doc\json`. There is none for the C-130J.
- A control says how it can be set: `set_state` (0 to a maximum), `fixed_step` (INC/DEC), `variable_step` (+3200/−3200), `action` TOGGLE, or `set_string` for radios.
- Only 3 % of the controls have names for their positions. For all others the number is known, but not which position it belongs to: read that in the Hub.
- `api_variant: momentary_last_position` marks push buttons.
- 209 controls, nearly all in the F-14 and AH-64D, only know TOGGLE. The firmware can't send that yet.

## P-51D data

- All 120 DCS-BIOS ids in p51map exist in your installed `P-51D.json` (19 Dec 2026, 192 entries). Addresses I compared match the library.
- Controls that take **steps only**, no absolute value: `RADIO_MODE2`, `RADIO_MODE3`, `CLOCK_ADJUST_BUTTON`, `RKT_COUNT_CON`, the trims and the endless knobs. The firmware must read the position back.
- `COLD_AIR` is a dial (0–65535), though the map gives it one switch.
- Twist grip: DCS has the axis "K-14 Range to target".

Switch values, from the names in DCS's own P-51D key bindings:

| Control | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Coolant, oil | OFF | CLOSE | AUTOMATIC | OPEN | |
| Mixture | IDLE CUT-OFF | RUN | EMERG. FULL RICH | | |
| Ignition | OFF | R | L | BOTH | |
| Bomb-rocket selector | SAFE | TRAIN | BOTH | ROCKETS | |
| Fuel selector | R.H. drop | **MAIN L.H. (rest)** | Fuselage | MAIN R.H. | L.H. drop |
| Rocket release | OFF | SINGLE | AUTO | | |
| Supercharger | AUTO | LOW (rest) | HIGH | | |
| Gun safety | CAMERA & SIGHT | OFF (rest) | GUNS, CAMERA & SIGHT | | |
| Bomb arming | ARM | OFF (rest) | CHEM RELEASE | | |
| Recognition lights | KEY | OFF (rest) | STEADY | | |
| K-14 gyro selector | FIXED | FIXED & GYRO (rest) | GYRO | | |
| BC-602 mode | T | R (rest) | REM | | |

The rest position is often 1, not 0.

Settled in M3 from DCS's own cockpit files (`clickabledata.lua`, key bindings, autostart):

- Wing and tail lights: 0 DIM, 1 OFF (rest), 2 BRIGHT. DCS-BIOS's position list has the names the other way round.
- Flap handle: UP is 65535 (rest), then 52428, 39321, 26214, 13107, and 50° is 0.
- Rocket delay: 1 DELAY, 0 INST. Ram air: 0 UNRAMMED FILTERED. Hot air: 0 HOT.
- BC-602 mode: `RADIO_MODE3` seems to step between T and R, `RADIO_MODE2` between R and REM. The firmware tries both and watches the result.

## Spitfire LF Mk IX, P-47D-40, F4U-1D (22 Dec 2026)

- Which number is which position: from DCS's own key names (`default.lua` of each module, with the values it sends) and its cockpit files, read on this PC. DCS-BIOS names hardly any, and the Corsair's gear handle the wrong way round: its list says 0 is GEAR DOWN, the cockpit file (`clickabledata.lua`: 1 down, 0 up, -1 brakes) makes DOWN 2 and BRAKES 0.
- All trims and dials take a position directly, so no trim has to be stepped as on the P-51D.
- P-47D: 20 breakers, pressing sends 1. F4U-1D: 23 breakers, 1 = pulled out, 0 = in; its reset button therefore sends 0 at each press and nothing on release.
- F4U-1D: some switches have no DCS-BIOS control, so they are buttons of a small joystick board (EXTRA), bound in the DCS controls menu.
- Assumed, to be seen in the cockpit: P-47D cockpit light (2 = ON), canopy switch (2 = OPEN by the key names, the DCS-BIOS list says the opposite), hatch knobs (1 = OPEN); F4U-1D gun camera (two sources disagree), bomb arming (0 = NOSE & TAIL by the key names), canopy handle (1 = OPEN); Spitfire gun safety (1 = FIRE).
- The same comparison found wrong numbers in the general warbird cockpit, corrected on 22 Dec 2026: P-47D landing gear, magnetos, fuel selector, gun switch, recognition lights, canopy, radio mode, rockets; F4U-1D landing gear, dive brake, tail wheel lock; Spitfire landing gear and radio mode.
- X-Plane and MSFS: names already checked for the P-51D and the warbird, for any propeller aircraft. No profile for these three aircraft as add-ons.
- None of it has met a running DCS yet: `npm run test:dcs`.

## Bf 109 K-4 (26 Dec 2026)

Made without the module, so nothing was read from its files. Sources:
- Names, kinds and addresses: `Bf-109K-4.lua` of DCS-BIOS, release 0.11.9 of 8 Nov 2026 and the version of 20 Dec 2026, which are the same.
- Order of the positions of ignition (named in DCS-BIOS), fuel pumps, radiators, radio and bomb fusing: the list of position names Eagle Dynamics posted in 2017 (forum.dcs.world/topic/163584). The fuel pumps are numbered there; for the last three, that 0 is the first one listed is a conclusion.
- 0 and 1 of most two-way switches: the community key bindings (github.com/Munkwolf/dcs-community-keybinds), which send the same numbers. Vents, kill switch and the breakers are not among them; for the breakers 1 is taken as ON.
- Which panel things stand on: the DCS manual. Places on a panel are free.
- `GOV_ON_OFF` and `GOV_AUTO_SWITCH` press the same switch; the first reads argument 62, which belongs to the MK 108 / rockets switch. Only the second is used.
- [ ] Assumed, to be seen in the cockpit: canopy handle (1 = CLOSED), kill switch (1 = CUT), trigger safety cover (1 = OPEN), both vents (1 = OPEN), ten breakers (1 = ON; the Corsair's are the other way round), and the order of the positions of radiators, radio and bomb fusing.
- [ ] Flap and trim wheels: DCS-BIOS sends +1 for all four, the community key bindings use -1 for flaps down and nose up. One of each pair may turn the wrong way.
- [ ] Landing gear buttons: is a short press enough, or must the button stay in?
- [ ] DCS's own names for its controls menu are not known here, so the binding sheet names none (throttle, wheel brakes).

## Test in the DCS-BIOS Hub

`npm run test:dcs` does all of this by itself and asks what only eyes can see. By hand:

Move the switch in the cockpit and note the number the Hub shows. The first three switches stay out of the sketch until their number is filled in (Firmware section of the app); the rest of the board works. No hardware needed, just the mouse:

- [ ] `LANDING_GEAR_CONTR0L_HANDLE`: is UP 0 or 1? (PORT)
- [ ] `OXYGEN_AUTO_MIX`: which number is 100% OXYGEN? (STBD)
- [ ] `RET_MASK_LVR`: which number is mask down? (INSTR)
- [ ] Assumed 1: guards open, salvo handles, fairing door and canopy release pulled, oxygen emergency valve open
- [ ] `COLD_AIR`: is ON the full end? Assumed so.
- [ ] `CANOPY_HAND_CRANK`: does it follow a position or a speed?

## Not checked

- Everything on real hardware. The sketches were compiled and run on a simulated ATmega32U4 and ATmega328P with simulated expanders, pots, bus and USB. The Mega sketches were only compiled.
- SimPanel56 does not exist yet, so these are choices, not facts. **Build the board to them, or change the pack:** U2, U3, U7, U8 at 0x20–0x23, the ribbon board at 0x24–0x27, a closed switch reads 0. Its XH plugs may have the same pin order as the SimPanel28.
- SimPanel28 LIGHT outputs: on = high, if I remember the TLP2345's polarity right (from memory).
- Servo using the timer behind PWM on D9/D10 (another reason to keep it off): from memory.

## The other sims (22 Dec 2026)
X-Plane, read in its Web API page (developer.x-plane.com/article/x-plane-web-api) and in the files of the X-Plane 12.4.4 on this PC:
- Built-in web server on port 8086, REST and WebSocket. Values since 12.1.1, commands since 12.1.4 (v2). "Disable Incoming Traffic" in Settings > Network switches it off (error 403).
- Values and commands are addressed by numbers that change with every start: look them up by name with `GET /api/v2/datarefs?filter[name]=…` and `/commands?filter[name]=…`. One unknown name makes the whole question fail (404), and before the first flight the lists are empty.
- WebSocket: `dataref_subscribe_values` (updates 10 times a second, only what changed), `dataref_set_values`, `command_set_is_active` with is_active true/false = pressed and held, with `duration: 0` = a tap. The REST call for commands is not meant for hardware.
- All names: Resources/plugins/DataRefs.txt and Commands.txt.

MSFS 2024, layout of the SimConnect messages read in the source of node-simconnect 4.2.1 (LGPL; our code is written from scratch, only the facts are used):
- Named pipe `\\.\pipe\Microsoft Flight Simulator\SimConnect`, or TCP on the port in the registry (HKCU, Microsoft Games\Flight Simulator, SimConnect_Port_IPv4).
- To the sim: size, protocol, 0xF0000000 | function, running number (4 bytes each, low byte first), then the arguments; names are 256 bytes long. Functions: 01 open, 04 map event, 05 send event, 0C define data, 0E request data, 10 set data, 17 subscribe to a system event, 35 system state.
- From the sim: size, protocol, kind, then the content. Kinds: 1 exception, 2 open, 3 quit, 4 event, 8 data, 15 system state.
- Protocol 4 (FSX SP2) works with MSFS 2020 and 2024 according to that project; it is enough for events and variables.
- Not tried against a running sim yet, neither X-Plane nor MSFS.

Names used in the MSFS profiles, read in the SDK documentation (docs.flightsimulator.com/html/Programming_Tools, Event IDs and Simulation Variables):
- Some events take the number of the battery, generator or engine first, so the profiles use the ones with the number in the name (`BATTERY1_SET`, `ALTERNATOR_ON 1`).
- Events that only flip a switch (external power, tail wheel lock) are sent only while the sim's own value differs from the switch.
- Magnetos go through the settable variables `RECIP ENG LEFT MAGNETO:n` and `RECIP ENG RIGHT MAGNETO:n`.
- There is no variable for a master caution lamp, and radio volume was left out.
- Fuel selector codes: 0 off, 1 all, 2 left, 3 right, 6 center.

X-Plane names in the profiles were compared with DataRefs.txt and Commands.txt here: all exist, can be written where we write, and have the right type. From memory: `gear/deploy_ratio` counts nose, left, right, and jets cut fuel with the mixture value.
