// SimPit support code: reads what is wired to the board. simpit.h (DCS-BIOS) and simpit_joystick.h build on it.
// The tables in the sketch stay in flash; one object per switch would nearly fill the RAM of a small board.
#pragma once
#include <Arduino.h>

#ifndef SIMPIT_DEBOUNCE_MS
#define SIMPIT_DEBOUNCE_MS 50 // a contact counts once it has been steady this long
#endif

namespace simpit {

// ------------------------------------------------------------------ tables (in flash)
// A place is an expander bit (chip number * 16 + bit) or a pin of the controller (PIN + number).
const uint8_t PIN = 0x80;
enum : uint8_t { GPA0, GPA1, GPA2, GPA3, GPA4, GPA5, GPA6, GPA7, GPB0, GPB1, GPB2, GPB3, GPB4, GPB5, GPB6, GPB7 };

struct Chip    { uint8_t address, inputsA, inputsB, pullupsA, pullupsB, closed; }; // closed: what a closed switch reads
struct Contact { uint8_t at; uint16_t value; };
/** One control with 1 to 16 contacts. `rest` is sent when none is closed for restMs, coming from a contact in the restFrom bits.
 *  Without restFrom bits nothing is sent then: a selector keeps its last position, a button says its value at every press. */
struct Switch  { const char *name; uint8_t first, count; uint16_t rest, restMs, restFrom; };
const uint16_t ANY = 0xFFFF;

// ------------------------------------------------------------------ state (in RAM)
const uint8_t NONE = 0xFE, UNKNOWN = 0xFF;
struct SwitchState  { uint8_t seen, held, sent; uint16_t since; };
struct EncoderState { uint8_t last; int8_t moved; };

template <typename T, size_t N> inline void start(T (&state)[N]) { memset(state, 0xFF, sizeof state); }
template <typename T> inline T fromFlash(const T &row) { T copy; memcpy_P(&copy, &row, sizeof copy); return copy; }
inline uint16_t now16() { return millis(); }

// ------------------------------------------------------------------ expanders (MCP23017)
const uint8_t IODIR = 0x00, GPPU = 0x0C, GPIO_IN = 0x12, OLAT = 0x14; // first of an A, B pair each
static uint16_t chipClosed[8], chipOut[8], chipShown[8]; // inputs, wanted outputs, outputs as sent
static uint8_t chipReady, chipKnown; // one bit per chip: set up, read at least once

// Not the Wire library: its interrupt takes up to 33 us, and that can cost an RS-485 board its place in the
// byte count, because the DCS-BIOS receiver has 40 us per byte. This code waits instead, and may be interrupted.
/** A chip that was cut off in the middle of a byte holds the data line until it is clocked out. */
inline void freeBus() {
  TWCR = 0;
  pinMode(SDA, INPUT);
  for (uint8_t i = 0; i < 9; i++) {
    pinMode(SCL, INPUT);  delayMicroseconds(5); // high, by the pull-up
    pinMode(SCL, OUTPUT); delayMicroseconds(5); // low
  }
  pinMode(SDA, INPUT_PULLUP);
  pinMode(SCL, INPUT_PULLUP);
  TWSR = 0;
  TWBR = (F_CPU / 100000 - 16) / 2; // 100 kHz
}
/** One step on the bus. Returns its status code, 0 if nothing happened within 1 ms. */
inline uint8_t busStep(uint8_t control) {
  TWCR = _BV(TWINT) | _BV(TWEN) | control;
  const uint16_t from = micros();
  while (!(TWCR & _BV(TWINT))) if ((uint16_t)((uint16_t)micros() - from) > 1000) { freeBus(); return 0; }
  return TWSR & 0xF8;
}
inline bool put(uint8_t v) {
  TWDR = v;
  const uint8_t s = busStep(0);
  return s == 0x18 || s == 0x28 || s == 0x40; // the chip said yes
}
inline void endBus() {
  TWCR = _BV(TWINT) | _BV(TWEN) | _BV(TWSTO);
  for (uint8_t n = 255; n && (TWCR & _BV(TWSTO)); n--) {}
}
inline bool writePair(uint8_t address, uint8_t reg, uint8_t a, uint8_t b) {
  const bool ok = busStep(_BV(TWSTA)) && put(address << 1) && put(reg) && put(a) && put(b);
  endBus();
  return ok;
}
inline bool readPair(uint8_t address, uint8_t reg, uint16_t &value) {
  bool ok = busStep(_BV(TWSTA)) && put(address << 1) && put(reg) && busStep(_BV(TWSTA)) && put(address << 1 | 1) && busStep(_BV(TWEA)) == 0x50;
  if (ok) {
    value = TWDR;
    ok = busStep(0) == 0x58;
    value |= (uint16_t)TWDR << 8;
  }
  endBus();
  return ok;
}
template <size_t N> void startChips(const Chip (&)[N]) { freeBus(); }
/** One bus transfer per call (0.6 ms at most), so the loop stays quick enough for the encoders.
 *  A chip that doesn't answer keeps its last state and is set up again when it is back. */
template <size_t N> void readChips(const Chip (&table)[N]) {
  static uint8_t i, step, rounds;
  static uint16_t at;
  if ((uint16_t)(now16() - at) < 1) return;
  at = now16();
  const Chip c = fromFlash(table[i]);
  const uint8_t bit = 1 << i;
  const uint16_t out = chipOut[i];
  bool ok = true, done = false;
  if (!(chipReady & bit)) { // outputs first, so no lamp flashes
    if (step == 0) { ok = writePair(c.address, OLAT, out, out >> 8); chipShown[i] = out; }
    else if (step == 1) ok = writePair(c.address, GPPU, c.pullupsA, c.pullupsB);
    else { ok = writePair(c.address, IODIR, c.inputsA, c.inputsB); if (ok) chipReady |= bit; }
    step++;
  } else if (out != chipShown[i]) { ok = writePair(c.address, OLAT, out, out >> 8); if (ok) chipShown[i] = out; }
  else {
    uint16_t bits;
    ok = readPair(c.address, GPIO_IN, bits);
    if (ok) {
      if (!c.closed) bits = ~bits;
      chipClosed[i] = bits & (c.inputsA | (uint16_t)c.inputsB << 8);
      chipKnown |= bit;
    }
    done = true;
  }
  if (!ok) chipReady &= ~bit;
  if (ok && !done) return;
  step = 0;
  if (++i < N) return;
  i = 0;
  if (++rounds == 0) chipReady = 0; // now and then write the settings again, in case a chip lost them
}

// ------------------------------------------------------------------ switches
inline bool isKnown(uint8_t at) { return (at & PIN) || (chipKnown >> (at >> 4) & 1); }
inline bool isClosed(uint8_t at) { return at & PIN ? digitalRead(at & ~PIN) == LOW : chipClosed[at >> 4] >> (at & 15) & 1; }

template <size_t N> void startContacts(const Contact (&table)[N]) {
  for (uint8_t i = 0; i < N; i++) {
    uint8_t at = pgm_read_byte(&table[i].at);
    if (at & PIN) pinMode(at & ~PIN, INPUT_PULLUP);
  }
}
/** Finds the closed contact and accepts it into st.held once it is steady. */
inline void settle(const Switch &s, const Contact *contacts, SwitchState &st, uint16_t debounce = SIMPIT_DEBOUNCE_MS) {
  uint8_t closed = NONE;
  for (uint8_t i = 0; i < s.count; i++) {
    uint8_t at = pgm_read_byte(&contacts[s.first + i].at);
    if (!isKnown(at)) return;
    if (closed == NONE && isClosed(at)) closed = i;
  }
  if (closed != st.seen) { st.seen = closed; st.since = now16(); }
  if (closed == st.held) return;
  uint16_t wait = debounce;
  if (closed == NONE) { // the rest position, or a gap between two detents
    if (s.restFrom ? st.held < 16 && !(s.restFrom >> st.held & 1) : s.count > 1) return;
    if (s.restFrom) wait = s.restMs;
  }
  if ((uint16_t)(now16() - st.since) >= wait) st.held = closed;
}
/** Released, and nothing to say about it */
inline bool isMute(const Switch &s, uint8_t held) { return held == NONE && !s.restFrom; }
inline uint16_t valueOf(const Switch &s, const Contact *contacts, uint8_t held) {
  return held == NONE ? s.rest : pgm_read_word(&contacts[s.first + held].value);
}

// ------------------------------------------------------------------ pots and encoders
/** Reading scaled to 0…65535. `from` may be the larger one: then the pot runs the other way. */
inline uint16_t readScaled(uint8_t pin, uint16_t from, uint16_t to) {
  const int32_t v = ((int32_t)analogRead(pin) - from) * 65535 / ((int32_t)to - from);
  return constrain(v, 0, 65535);
}
inline void smoothen(uint16_t &smooth, uint16_t v, uint8_t &isNew) {
  if (isNew) { smooth = v; isNew = 0; } else smooth += ((int32_t)v - smooth) / 8;
}
/** Both ends are reached for certain. */
inline uint16_t toEnds(uint16_t v) { return v < 512 ? 0 : v > 65535 - 512 ? 65535 : v; }
inline void startEncoder(uint8_t a, uint8_t b, EncoderState &st) {
  pinMode(a, INPUT_PULLUP);
  pinMode(b, INPUT_PULLUP);
  delayMicroseconds(50); // let the pull-ups charge the wires
  st.last = digitalRead(a) << 1 | digitalRead(b);
  st.moved = 0;
}
/** Adds up the signal changes. Same direction as the RotaryEncoder of the DCS-BIOS library. */
inline void readEncoder(uint8_t a, uint8_t b, EncoderState &st) {
  static const int8_t MOVE[16] PROGMEM = { 0, 1, -1, 0, -1, 0, 0, 1, 1, 0, 0, -1, 0, -1, 1, 0 };
  const uint8_t pins = digitalRead(a) << 1 | digitalRead(b);
  st.moved = constrain(st.moved + (int8_t)pgm_read_byte(&MOVE[st.last << 2 | pins]), -100, 100);
  st.last = pins;
}

} // namespace simpit
