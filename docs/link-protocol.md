# SimPit Link: what boards and the PC program say to each other

Boards report plain facts ("contact 12 closed", "dial 3 at 40 %"). What a contact means is decided on the PC, so a change of
aircraft, sim or switch logic never needs a new flash. Only a change of wiring does.

## The frame

The same on USB (serial port, 250000 baud) and on the RS-485 bus (250000 baud, 8N1).

| Byte | Meaning |
|---|---|
| 0 | `A5` |
| 1 | number of data bytes, 0 to 48 |
| 2 | address of the board, 1 to 126; bit 7 is set in what a board says; 0 = every board |
| 3 | bus only: number of this frame in the upper half, number of the last frame received in the lower half; `FF` on USB |
| 4 | type, a letter; 0 = nothing to say (bus only) |
| 5… | data |
| last | CRC-8 (Dallas/Maxim, `_crc_ibutton_update`) over bytes 1 to the end of the data |

## From a board

| Type | Data |
|---|---|
| `H` hello | protocol (1), role (0 own USB cable, 1 main board, 2 on the bus), numbers of contacts, dials, encoders and outputs, the map number (4 bytes, low first), then the board's name |
| `I` contacts | per group of 16: group, state (2 bytes, 1 = closed), known (2 bytes, 1 = this contact was read at least once) |
| `D` dials | per dial: index, value 0 to 65535 (2 bytes) |
| `E` encoders | per encoder: index, detents since the last time (signed) |
| `N` boards on the bus | per board: address, 1 = it answers. Main board only |

A board says hello after it starts and when asked, and then its whole state. After that only what changed.
The map number is a checksum of the pin tables. If it isn't the one in `simpit-link.json`, firmware and map don't belong together.

## To a board

| Type | Data |
|---|---|
| `?` | say hello and everything else. To address 0: every board |
| `O` outputs | per output: index, value 0 to 255 |
| `P` | nothing. The PC program sends it every second |
| `Z` | all outputs off, except those that follow a dial or switch |

Without a frame from the PC for 5 s a board switches the sim's lamps off. Lights that follow a dial go on working.

## The bus

One main board has the USB cable and asks the others in turn; they speak only when asked. Data frames are numbered 1 to 14, then
1 again; 0 is the first one after a start and is always accepted; 15 = no data in this frame, or nothing received yet. A frame is
repeated until its number comes back. The main board passes everything on to the PC as it is.

## Sharing

An output on the same signal as a dial or a two-position switch follows it directly: on the same board, or through the main
board. With a USB cable on each board the PC program does it.
