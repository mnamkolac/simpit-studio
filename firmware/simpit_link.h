// SimPit support code for the universal firmware: tells the PC program what every switch, dial and encoder does, and sets
// lamps and lights. It knows no sim: what a contact means is decided on the PC. The protocol is in docs/link-protocol.md.
// A board has its own USB cable (SIMPIT_USB), or it is the main board with the cable to the PC and the RS-485 bus to the
// others (SIMPIT_MAIN), or it hangs on that bus (SIMPIT_SUB).
#pragma once
#include <util/crc16.h>
#include "simpit_io.h"

#define SIMPIT_USB 0
#define SIMPIT_MAIN 1
#define SIMPIT_SUB 2
#ifndef SIMPIT_INPUTS
#define SIMPIT_INPUTS 0
#endif
#ifndef SIMPIT_DIALS
#define SIMPIT_DIALS 0
#endif
#ifndef SIMPIT_TURNS
#define SIMPIT_TURNS 0
#endif
#ifndef SIMPIT_OUTS
#define SIMPIT_OUTS 0
#endif
#ifndef SIMPIT_SHARES
#define SIMPIT_SHARES 0
#endif
#ifndef SIMPIT_SUBS
#define SIMPIT_SUBS 0
#endif

namespace simpit {

// ------------------------------------------------------------------ tables (in flash), all in the sketch
struct Dial  { uint8_t pin; uint16_t from, to; };        // raw readings at 0 and at full
struct Turn  { uint8_t a, b, steps; };                   // encoder: signal changes per detent
struct Out   { uint8_t at, dims; };                      // lamp or light; dims: PWM
struct Share { uint8_t board, kind, index, toBoard, to; }; // an output that follows an input, with or without a PC
enum : uint8_t { DIAL, CLOSED, OPENED };                 // what it follows: a dial, or a contact while closed or open

// ------------------------------------------------------------------ frames, the same on USB and on the bus
const uint8_t PROTOCOL = 1, SYNC = 0xA5, DATA = 48, ANSWER = 0x80, EVERYONE = 0, NO_DATA = 15;
const uint32_t LINK_BAUD = 250000;
struct Frame { uint8_t sync, length, address, control, type, data[DATA + 1]; }; // the check byte follows the data
const uint8_t AROUND = 6; // bytes of a frame besides its data

inline uint8_t checkOf(const Frame &f) {
  const uint8_t *p = &f.length;
  uint8_t crc = 0;
  for (uint8_t n = f.length + 4; n; n--) crc = _crc_ibutton_update(crc, *p++);
  return crc;
}
inline void seal(Frame &f) { f.sync = SYNC; f.data[f.length] = checkOf(f); }
/** Takes one byte; true when it completes a sound frame. */
inline bool feed(Frame &f, uint8_t &n, uint8_t c) {
  if (!n && c != SYNC) return false;
  ((uint8_t *)&f)[n++] = c;
  if (n == 2 && c > DATA) { n = 0; return false; }
  if (n < AROUND || n < AROUND + f.length) return false;
  n = 0;
  return checkOf(f) == f.data[f.length];
}
inline void open(Frame &f, uint8_t type) { f.length = 0; f.address = SIMPIT_ADDRESS | ANSWER; f.control = NO_DATA << 4 | NO_DATA; f.type = type; }
inline void add(Frame &f, uint8_t v) { f.data[f.length++] = v; }

} // namespace simpit
extern const uint8_t inputs[];
extern const simpit::Dial dials[];
extern const simpit::Turn turns[];
extern const simpit::Out outs[];
extern const simpit::Share shares[];
extern const uint8_t subs[];
namespace simpit {

// ------------------------------------------------------------------ outputs
inline void setOut(uint8_t i, uint8_t value) {
#if SIMPIT_OUTS
  if (i >= SIMPIT_OUTS) return;
  const Out o = fromFlash(outs[i]);
  if (!(o.at & PIN)) {
    const uint16_t bit = 1u << (o.at & 15);
    if (value) chipOut[o.at >> 4] |= bit; else chipOut[o.at >> 4] &= ~bit;
  } else if (o.dims) analogWrite(o.at & ~PIN, value);
  else digitalWrite(o.at & ~PIN, value != 0);
#else
  (void)i; (void)value;
#endif
}

// ------------------------------------------------------------------ shared values
#if SIMPIT_SHARES
static uint8_t shareValue[SIMPIT_SHARES], shareDue[(SIMPIT_SHARES + 7) / 8]; // due: another board has to hear it
#endif
/** Outputs of `board`, or of every board, get their shared value again. */
inline void shareAgain(uint8_t board = EVERYONE) {
#if SIMPIT_SHARES
  for (uint8_t k = 0; k < SIMPIT_SHARES; k++) {
    const Share s = fromFlash(shares[k]);
    if (board != EVERYONE && s.toBoard != board) continue;
    if (s.toBoard == SIMPIT_ADDRESS) setOut(s.to, shareValue[k]); else shareDue[k >> 3] |= 1 << (k & 7);
  }
#else
  (void)board;
#endif
}
/** Looks in a frame of a board for inputs that outputs follow. */
inline void shareFrom(const Frame &f) {
#if SIMPIT_SHARES
  if (f.type != 'I' && f.type != 'D') return;
  for (uint8_t k = 0; k < SIMPIT_SHARES; k++) {
    const Share s = fromFlash(shares[k]);
    if (s.board != (f.address & ~ANSWER) || (s.kind == DIAL) != (f.type == 'D')) continue;
    uint8_t v = shareValue[k];
    if (f.type == 'D') { for (uint8_t i = 0; i < f.length; i += 3) if (f.data[i] == s.index) v = f.data[i + 2]; }
    else for (uint8_t i = 0; i < f.length; i += 5) if (f.data[i] == s.index >> 4) {
      const uint8_t byte = i + 1 + (s.index >> 3 & 1), bit = 1 << (s.index & 7);
      if (f.data[byte + 2] & bit) v = !(f.data[byte] & bit) == (s.kind == OPENED) ? 255 : 0;
    }
    if (v == shareValue[k]) continue;
    shareValue[k] = v;
    if (s.toBoard == SIMPIT_ADDRESS) setOut(s.to, v); else shareDue[k >> 3] |= 1 << (k & 7);
  }
#else
  (void)f;
#endif
}

// ------------------------------------------------------------------ inputs
static bool helloDue = true;
#if SIMPIT_INPUTS
const uint8_t WORDS = (SIMPIT_INPUTS + 15) / 16;
static uint16_t steady[WORDS], known[WORDS], unsent[WORDS], once[WORDS], twice[WORDS];
/** 16 contacts per call. A change counts after four equal looks in a row, 5 ms apart. */
inline void scanInputs() {
  static uint8_t w;
  static uint16_t at;
  if (!w) { if ((uint16_t)(now16() - at) < 5) return; at = now16(); }
  uint16_t closed = 0, seen = 0;
  for (uint8_t b = 0, i = w * 16; b < 16 && i < SIMPIT_INPUTS; b++, i++) {
    const uint8_t place = pgm_read_byte(&inputs[i]);
    if (!isKnown(place)) continue;
    seen |= 1u << b;
    if (isClosed(place)) closed |= 1u << b;
  }
  const uint16_t fresh = seen & ~known[w]; // the first look at a contact counts at once
  steady[w] = (steady[w] & ~fresh) | (closed & fresh);
  known[w] |= fresh;
  const uint16_t differs = (closed ^ steady[w]) & seen;
  twice[w] = (twice[w] ^ once[w]) & differs;
  once[w] = ~once[w] & differs;
  const uint16_t flips = differs & ~(once[w] | twice[w]);
  steady[w] ^= flips;
  unsent[w] |= fresh | flips;
  if (++w == WORDS) w = 0;
}
#endif
#if SIMPIT_DIALS
struct DialState { uint16_t smooth, sent; uint8_t isNew, unsent; };
static DialState dialState[SIMPIT_DIALS];
/** One dial per call: a reading takes 0.1 ms. */
inline void readDial() {
  static uint8_t i;
  const Dial d = fromFlash(dials[i]);
  DialState &st = dialState[i];
  i = (i + 1) % SIMPIT_DIALS;
  const bool first = st.isNew;
  smoothen(st.smooth, readScaled(d.pin, d.from, d.to), st.isNew);
  const uint16_t v = toEnds(st.smooth), diff = v > st.sent ? v - st.sent : st.sent - v;
  if (!first && diff < 192 && !(diff && (v == 0 || v == 65535))) return;
  st.sent = v;
  st.unsent = 1;
}
#endif
#if SIMPIT_TURNS
static EncoderState turnState[SIMPIT_TURNS];
inline void readTurns() { for (uint8_t i = 0; i < SIMPIT_TURNS; i++) { const Turn t = fromFlash(turns[i]); readEncoder(t.a, t.b, turnState[i]); } }
#endif
inline void allUnsent() {
#if SIMPIT_INPUTS
  for (uint8_t w = 0; w < WORDS; w++) unsent[w] = known[w];
#endif
#if SIMPIT_DIALS
  for (DialState &st : dialState) if (!st.isNew) st.unsent = 1;
#endif
#if SIMPIT_TURNS
  for (EncoderState &st : turnState) st.moved = 0; // nobody listened: old steps are worth nothing
#endif
}
/** What this board has to say next, or false. Only states are kept, never a queue, so nothing overflows or gets lost. */
inline bool compose(Frame &f) {
  if (helloDue) {
    helloDue = false;
    allUnsent();
    open(f, 'H');
    static const uint8_t about[] PROGMEM = { PROTOCOL, SIMPIT_ROLE, SIMPIT_INPUTS, SIMPIT_DIALS, SIMPIT_TURNS, SIMPIT_OUTS };
    for (uint8_t i = 0; i < sizeof about; i++) add(f, pgm_read_byte(&about[i]));
    for (uint8_t i = 0; i < 4; i++) add(f, (uint32_t)SIMPIT_MAP >> 8 * i);
    static const char name[] PROGMEM = SIMPIT_NAME;
    for (uint8_t i = 0; i < sizeof name - 1 && f.length < DATA; i++) add(f, pgm_read_byte(&name[i]));
    return true;
  }
#if SIMPIT_INPUTS
  open(f, 'I');
  for (uint8_t w = 0; w < WORDS && f.length + 5 <= DATA; w++) if (unsent[w]) {
    unsent[w] = 0;
    add(f, w);
    add(f, steady[w]); add(f, steady[w] >> 8);
    add(f, known[w]); add(f, known[w] >> 8);
  }
  if (f.length) return true;
#endif
#if SIMPIT_TURNS
  open(f, 'E');
  for (uint8_t i = 0; i < SIMPIT_TURNS && f.length + 2 <= DATA; i++) {
    const int8_t per = pgm_read_byte(&turns[i].steps), moved = turnState[i].moved / per;
    if (!moved) continue;
    turnState[i].moved -= moved * per;
    add(f, i); add(f, moved);
  }
  if (f.length) return true;
#endif
#if SIMPIT_DIALS
  open(f, 'D');
  for (uint8_t i = 0; i < SIMPIT_DIALS && f.length + 3 <= DATA; i++) if (dialState[i].unsent == 1) {
    dialState[i].unsent = 0;
    add(f, i); add(f, dialState[i].sent); add(f, dialState[i].sent >> 8);
  }
  if (f.length) return true;
#endif
  return false;
}
/** A frame for this board */
inline void obey(const Frame &f) {
  if (f.type == '?') helloDue = true;
#if SIMPIT_OUTS
  else if (f.type == 'O') for (uint8_t i = 0; i + 1 < f.length; i += 2) setOut(f.data[i], f.data[i + 1]);
  else if (f.type == 'Z') { for (uint8_t i = 0; i < SIMPIT_OUTS; i++) setOut(i, 0); shareAgain(SIMPIT_ADDRESS); }
#endif
}

// ------------------------------------------------------------------ the RS-485 bus
#if SIMPIT_ROLE != SIMPIT_USB
#ifdef USART1_TX_vect
#define SIMPIT_BUS Serial1
#define SIMPIT_BUS_SENT USART1_TX_vect
#define SIMPIT_BUS_TELL (UCSR1B |= _BV(TXCIE1))
#else
#define SIMPIT_BUS Serial
#define SIMPIT_BUS_SENT USART_TX_vect
#define SIMPIT_BUS_TELL (UCSR0B |= _BV(TXCIE0))
#endif
} // namespace simpit
/** The last bit is out: let go of the bus at once, whatever the loop is busy with. */
ISR(SIMPIT_BUS_SENT) { if (SIMPIT_BUS.availableForWrite() == SERIAL_TX_BUFFER_SIZE - 1) digitalWrite(SIMPIT_BUS_ENABLE, LOW); }
namespace simpit {
inline void startBus() {
  digitalWrite(SIMPIT_BUS_ENABLE, LOW);
  pinMode(SIMPIT_BUS_ENABLE, OUTPUT);
  SIMPIT_BUS.begin(LINK_BAUD);
#if defined(__AVR_ATmega2560__) || defined(__AVR_ATmega1280__)
  pinMode(19, INPUT_PULLUP);
#else
  pinMode(0, INPUT_PULLUP); // the transceiver lets go of this line while it sends
#endif
  SIMPIT_BUS_TELL;
}
/** The whole frame goes into the buffer in one piece, so there is no gap in which the bus could be let go. */
inline void toBus(Frame &f) {
  seal(f);
  digitalWrite(SIMPIT_BUS_ENABLE, HIGH);
  noInterrupts();
  SIMPIT_BUS.write((const uint8_t *)&f, AROUND + f.length);
  interrupts();
}
/** Next frame from the bus. Half a frame is forgotten after a silence, which never happens inside one. */
inline bool fromBus(Frame &f) {
  static uint8_t n;
  static uint16_t at;
  if (n && (uint16_t)((uint16_t)micros() - at) > 500 && !SIMPIT_BUS.available()) n = 0;
  while (SIMPIT_BUS.available()) { at = micros(); if (feed(f, n, SIMPIT_BUS.read())) return true; }
  return false;
}
/** Frames with data carry a number from 1 to 14, so a repeated one is noticed; 0 is the first after a start and always counts. */
inline uint8_t nextNumber(uint8_t n) { return n % 14 + 1; }
inline bool isNews(const Frame &f, uint8_t &last) {
  const uint8_t number = f.control >> 4;
  if (number == NO_DATA || (number && number == last)) return false;
  last = number;
  return true;
}
#endif

#if SIMPIT_ROLE == SIMPIT_SUB
/** Answers when the main board asks. What it said is repeated until the main board has it. */
inline void talk() {
  static Frame heard, mine;
  static uint8_t number = NO_DATA, next, last = NO_DATA;
  static uint16_t heardAt, askedAt, aliveAt;
  static bool due, dark = true;
  if (due) {
    if ((uint16_t)((uint16_t)micros() - heardAt) < 60) return; // the main board lets go of the bus first
    due = false;
    if (number == NO_DATA) { if (compose(mine)) { shareFrom(mine); number = next; next = nextNumber(next); } else open(mine, 0); }
    mine.control = number << 4 | last;
    toBus(mine);
    return;
  }
  while (fromBus(heard)) {
    if (heard.address != SIMPIT_ADDRESS) continue;
    heardAt = micros();
    askedAt = aliveAt = now16();
    due = true;
    dark = false;
    if (number != NO_DATA && (heard.control & 15) == number) number = NO_DATA;
    if (isNews(heard, last)) obey(heard);
    return;
  }
  // Nobody asks: lights that follow a dial of this board still do. The main board asks for everything when it is back.
  if ((uint16_t)(now16() - askedAt) > 500) { askedAt = now16() - 500; number = NO_DATA; if (compose(mine)) shareFrom(mine); }
  if (!dark && (uint16_t)(now16() - aliveAt) > 5000) { dark = true; open(mine, 'Z'); obey(mine); }
}
#else

// ------------------------------------------------------------------ the PC
static bool pcHere;
static uint16_t pcAt;
inline bool fitsPC(const Frame &f) { return Serial.availableForWrite() >= AROUND + f.length; }
inline void toPC(Frame &f) { seal(f); Serial.write((const uint8_t *)&f, AROUND + f.length); }

#if SIMPIT_ROLE == SIMPIT_MAIN
// ------------------------------------------------------------------ the main board asks the others in turn
struct Sub { uint8_t last, next, misses; bool there, sync; };
static Sub sub[SIMPIT_SUBS];
static Frame down;                    // on its way to a board, until that board says it has it
static uint8_t downTo = 255, downNumber;
static bool rollDue = true;           // which boards answer, for the PC
inline uint8_t addressOf(uint8_t i) { return pgm_read_byte(&subs[i]); }
inline uint8_t subAt(uint8_t address) { uint8_t i = 0; while (i < SIMPIT_SUBS && addressOf(i) != address) i++; return i; }
inline void forSub(uint8_t i) {
  if (downTo != 255) return;
  if (sub[i].sync) { sub[i].sync = false; open(down, '?'); downTo = i; downNumber = 0; return; }
#if SIMPIT_SHARES
  open(down, 'O');
  for (uint8_t k = 0; k < SIMPIT_SHARES && down.length + 2 <= DATA; k++) {
    if (!(shareDue[k >> 3] >> (k & 7) & 1)) continue;
    const Share s = fromFlash(shares[k]);
    if (s.toBoard != addressOf(i)) continue;
    shareDue[k >> 3] &= ~(1 << (k & 7));
    add(down, s.to); add(down, shareValue[k]);
  }
  if (down.length) { downTo = i; downNumber = sub[i].next = nextNumber(sub[i].next); }
#endif
}
inline void askSubs() {
  static Frame heard;
  static uint8_t i, step; // 0 ask, 1 wait for the answer, 2 pass it on to the PC
  static uint16_t at, lostAt;
  Sub &s = sub[i];
  if (step == 0) {
    i = (i + 1) % SIMPIT_SUBS;
    Sub &n = sub[i];
    if (!n.there) { // a board that isn't there costs time: look for it now and then
      if (downTo == i) downTo = 255;
      if ((uint16_t)(now16() - lostAt) < 100) return;
      lostAt = now16();
    } else forSub(i);
    static Frame ask;
    const bool has = downTo == i;
    if (has) ask = down; else open(ask, 0);
    ask.address = addressOf(i);
    ask.control = (has ? downNumber : NO_DATA) << 4 | n.last;
    while (SIMPIT_BUS.available()) SIMPIT_BUS.read();
    toBus(ask);
    at = micros();
    step = 1;
    return;
  }
  if (step == 1) {
    if (fromBus(heard)) {
      if (heard.address != (addressOf(i) | ANSWER)) return;
      s.misses = 0;
      if (!s.there) { s.there = s.sync = rollDue = true; shareAgain(addressOf(i)); }
      if (downTo == i && (heard.control & 15) == downNumber) downTo = 255;
      const bool started = !(heard.control >> 4);
      step = isNews(heard, s.last) ? 2 : 0;
      if (!step && !s.last) s.last = NO_DATA; // a 0 counts once: the next one means another start
      if (step && started) shareAgain(addressOf(i)); // it has just started, so its lights are off
      if (step) shareFrom(heard);
    } else {
      // a full question takes 2.2 ms, a full answer as long, and the other board may be busy for 1.5 ms
      if ((uint16_t)((uint16_t)micros() - at) < 7000) return;
      step = 0;
      if (s.there && ++s.misses > 20) { s.there = false; s.last = NO_DATA; rollDue = true; }
      return;
    }
  }
  if (step == 2) {
    if (pcHere && !fitsPC(heard)) return;
    if (pcHere) toPC(heard);
    step = 0;
  }
}
#endif

inline void toOwnPC() {
  static Frame mine;
  static bool waiting;
  if (!waiting) {
#if SIMPIT_ROLE == SIMPIT_MAIN
    if (rollDue && !helloDue) {
      rollDue = false;
      open(mine, 'N');
      for (uint8_t i = 0; i < SIMPIT_SUBS; i++) { add(mine, addressOf(i)); add(mine, sub[i].there); }
      waiting = true;
    } else
#endif
    waiting = compose(mine);
    if (waiting) shareFrom(mine);
  }
  if (!waiting || (pcHere && !fitsPC(mine))) return;
  if (pcHere) toPC(mine);
  waiting = false;
}
inline void hearPC() {
  static Frame heard;
  static uint8_t n;
  static bool whole;
#if SIMPIT_ROLE == SIMPIT_MAIN
  static uint8_t dark; // boards told so far that the PC is gone
#endif
  if (!whole) while (Serial.available()) if ((whole = feed(heard, n, Serial.read()))) break;
  if (whole) {
    pcAt = now16();
    if (!pcHere) { // back after a pause: it gets everything, and tells the lamps in return
      pcHere = helloDue = true;
#if SIMPIT_ROLE == SIMPIT_MAIN
      dark = 0;
      rollDue = true;
      for (Sub &s : sub) s.sync = s.there;
#endif
    }
    const uint8_t to = heard.address;
#if SIMPIT_ROLE == SIMPIT_MAIN
    if (to != SIMPIT_ADDRESS && to != EVERYONE) {
      const uint8_t i = subAt(to);
      if (i < SIMPIT_SUBS && sub[i].there) {
        if (downTo != 255) return; // one at a time: it waits here
        down = heard;
        downTo = i;
        downNumber = sub[i].next = nextNumber(sub[i].next);
      }
      whole = false;
      return;
    }
    if (to == EVERYONE && heard.type == '?') { rollDue = true; for (Sub &s : sub) s.sync = s.there; }
#endif
    whole = false;
    if (to == SIMPIT_ADDRESS || to == EVERYONE) obey(heard);
    return;
  }
  // The PC program says something every second. Without it no lamp may go on showing what the sim said last.
  if (!pcHere || (uint16_t)(now16() - pcAt) < 5000) return;
#if SIMPIT_ROLE == SIMPIT_MAIN
  for (; dark < SIMPIT_SUBS; dark++) if (sub[dark].there) {
    if (downTo != 255) return;
    open(down, 'Z');
    downTo = dark;
    downNumber = sub[dark].next = nextNumber(sub[dark].next);
    shareAgain(addressOf(dark));
  }
  dark = 0;
#endif
  pcHere = false;
  open(heard, 'Z');
  obey(heard);
}
inline void talk() {
  hearPC();
  toOwnPC();
#if SIMPIT_ROLE == SIMPIT_MAIN
  askSubs();
#endif
}
#endif

// ------------------------------------------------------------------ all together
inline void begin() {
#if SIMPIT_OUTS
  for (uint8_t i = 0; i < SIMPIT_OUTS; i++) { const uint8_t at = pgm_read_byte(&outs[i].at); if (at & PIN) pinMode(at & ~PIN, OUTPUT); }
#endif
#if SIMPIT_INPUTS
  for (uint8_t i = 0; i < SIMPIT_INPUTS; i++) { const uint8_t at = pgm_read_byte(&inputs[i]); if (at & PIN) pinMode(at & ~PIN, INPUT_PULLUP); }
#endif
#if SIMPIT_DIALS
  start(dialState);
#endif
#if SIMPIT_TURNS
  for (uint8_t i = 0; i < SIMPIT_TURNS; i++) { const Turn t = fromFlash(turns[i]); startEncoder(t.a, t.b, turnState[i]); }
#endif
#if SIMPIT_ROLE != SIMPIT_SUB
  Serial.begin(LINK_BAUD);
#endif
#if SIMPIT_ROLE != SIMPIT_USB
  startBus();
#endif
#if SIMPIT_ROLE == SIMPIT_MAIN
  for (Sub &s : sub) s.last = NO_DATA;
#endif
}
inline void run() {
#if SIMPIT_TURNS
  readTurns(); // the sketch reads the expanders before and after: a quick turn must not outrun the loop
#endif
#if SIMPIT_INPUTS
  scanInputs();
#endif
#if SIMPIT_DIALS
  readDial();
#endif
#if SIMPIT_TURNS
  readTurns();
#endif
  talk();
}

} // namespace simpit
