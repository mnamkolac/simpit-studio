# SimPit I/O Studio

**Try it in the browser: https://mnamkolac.github.io/simpit-studio/** Nothing to install; your setup stays in your own browser.

This project was done with extensive help of claude opus 5.6.

Pick boards, place every cockpit control on a pin, get ready-to-flash firmware and wiring sheets.
Seven cockpits so far: the P-51D, Spitfire LF Mk IX, P-47D-40, F4U-1D and Bf 109 K-4, each with its own drawings, a general warbird and a general jet. They fly DCS, X-Plane 12 and MSFS 2024. Other aircraft, boards and sims plug in as data packs or target plug-ins.

Status: **Nothing has run on real hardware or with a running sim yet**; the firmware runs on simulated boards and the PC link against stand-in sims.

## Finding your way

The start page offers a ready cockpit, your own, or an example to play with. Then four steps, one at a time:
1. **Cockpit:** pick one. Click a switch to see what it does and where its wires go.
2. **Boards:** boards you can buy are suggested so that everything fits. Change any of them.
3. **Try it:** click the switches in the drawing and see what the sim would get. No hardware needed.
4. **Build it:** parts list, wiring sheets, firmware, in that order.

**Everything** (top right) is the full page: pin tables, board designer, rules, aircraft editor. The sections below describe that page. Both work on the same setup, so you can switch at any time.

## Aircraft

The menu at the top switches between aircraft; each keeps its own setup. "Import an aircraft" reads a DCS-BIOS control list (`Saved Games\DCS\Scripts\DCS-BIOS\doc\json`) and gives a panel-by-panel list, wiring and firmware for it, without drawings. To build one in for good: `node tools/import-aircraft.mjs "<list>.json" "<name>"`.

The Spitfire, P-47D, F4U-1D and Bf 109 K-4 are drawn from the descriptions in `tools/aircraft`; after a change there run `npm run aircraft`. The circuit breakers of the P-47D and F4U-1D are a group of their own. One button resets them all, so their board can be left out.

The Bf 109 K-4 was made without owning the module. 22 of its switches carry numbers that are assumed; the app marks them, and `npm run test:dcs` checks them. If you own it, please report what it says.

## Trying an aircraft in DCS without any hardware

`npm run test:dcs`, then sit in the P-51D, Spitfire, P-47D, F4U-1D or Bf 109 K-4 on the ground with the engine off. It moves every switch over DCS-BIOS, reads back whether it moved, and puts it back. It asks about the few numbers only eyes can check. Jettison, triggers, starter and landing gear are never moved. The result is in `build/dcs-test`.

## Cockpits, profiles and the PC link

The general cockpits have three modules and a throttle. Its switches have neutral names. A profile (`packs/profiles`) says what each one is called in one sim or aircraft. The universal firmware only reports what every contact does; the PC link (`src/link`) translates, so changing the sim never means flashing again. The P-51D also keeps its direct DCS-BIOS sketches.

The Aircraft section lists the profiles and what each one covers, and holds the editor for your own. The Fly section shows the boards on screen, so a profile can be tried without hardware. Reaching real boards and sims needs the Windows app.

## The Windows app

`src-tauri/target/release/simpit-studio.exe`, one file, no installer. It is the same page plus two things a browser can't do:
- **Fly:** plug in the boards, start the sim, press Start. It finds both by itself and picks the profile for the aircraft.
- **Compile and upload**, at the top of the Firmware section. The first time it offers to fetch the Arduino compiler into a folder of its own; an Arduino IDE on the PC is not touched.

It talks only to this PC, never to another computer, apart from that one download. Build it with `npm run app` (needs Rust and the Microsoft C++ Build Tools). It keeps its own setups: move one over from the browser with Save and Load.

## Boards

Every part of a cockpit can have as many boards as you like: a further board takes what the others have no room for, or one panel gets a board of its own. Pick a ready-made board (SimPanels, Pro Micro, Leonardo, Nano, Uno, Mega, Leo Bodnar), a ready-made design, or your own. The Designer section changes a design before you order it: controller, number of I/O expanders and their addresses, inputs or LEDs per expander, voltage, link. It shows what fits each slot, how few expanders are enough, a parts list and the chip connections.

## Firmware and sheets

The Firmware section shows each board as ready or lists what is missing, and downloads one folder per sketch plus a read-me. The Sheets section prints wiring sheets, joystick binding sheets and the parts list. A sketch is only tables; the headers in `firmware/` do the work. Targets are in `src/targets/`, behind the interface in `types.ts`.

## Use it

```powershell
npm install
npm run build
```

Then open `dist/index.html` with a double-click. It is one file and needs no internet. It reads today's `p51-setup.json`; what it saves (`p-51d-setup.json`) is the new format, which the old page can't read.

| Command | Does |
|---|---|
| `npm run dev` | Live page while editing |
| `npm run setup:arduino` | Once, before the tests: arduino-cli, AVR core, DCS-BIOS and joystick library in `.arduino/`, pinned in `firmware/versions.json` |
| `npm run test:all` | All tests, nine files at a time, about a minute: the side-by-side comparison with the original page, a build of every sketch, and the boards run on a simulated Pro Micro or Nano |
| `npm run check` | Types only |
| `npm run aircraft` | Makes the packs of the Spitfire, P-47D, F4U-1D and Bf 109 K-4 again from `tools/aircraft` |
| `npm run test:dcs` | Tries every switch of an aircraft in the running DCS |
| `npm run app` | The Windows .exe, a few minutes |

- [docs/facts.md](docs/facts.md): what was checked in the library and DCS sources, and what was not
- [docs/link-protocol.md](docs/link-protocol.md): what the boards and the PC say to each other
- [schemas/](schemas/): aircraft pack, board pack, project file, with examples
- [packs/](packs/): aircraft, boards and ready-made designs. Edit these, not the code; `npm run test:all` checks them

## License

© 2026 mnamkolac. [GNU General Public License, version 3](LICENSE): use, change and share it; whoever passes on a changed version shares it under the same license, with its source. No warranty.
The control lists of the P-51D, Spitfire, P-47D, F4U-1D and Bf 109 K-4 come from [DCS-BIOS](https://github.com/DCS-Skunkworks/dcs-bios) (GPL 3). Other parts made by others are in THIRD-PARTY-LICENSES.txt.

Not connected with Eagle Dynamics, Laminar Research, Microsoft or the makers of the aircraft and boards named here.
