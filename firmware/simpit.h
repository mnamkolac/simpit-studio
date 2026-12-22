// SimPit support code for DCS-BIOS sketches: sends what simpit_io.h reads, and shows what DCS sends back.
// The sketch holds the tables: what is wired where, and what DCS wants to hear.
#pragma once
#include "simpit_io.h"

#ifndef SIMPIT_SYNC
#define SIMPIT_SYNC 1 // 1: when a mission starts, send every switch position, so DCS matches the cockpit
#endif

namespace simpit {

// ------------------------------------------------------------------ tables (in flash) and state (in RAM)
/** DCS takes only steps here: step until its own value matches. `other` is a second name for the same switch. */
struct Stepper { Switch sw; const char *other; uint8_t word; uint16_t mask; uint8_t shift; };
struct Pot     { const char *name; uint8_t pin; uint16_t from, to; };              // raw readings at 0 and at full
struct Trim    { const char *name; uint8_t pin; uint16_t from, to; uint8_t word; }; // word: the gauge to follow
struct Encoder { const char *name, *less, *more; uint8_t a, b, steps; };            // steps: signal changes per detent
struct Lamp    { uint8_t at, word; uint16_t mask; };
struct Dimmer  { uint8_t pin, word; };

struct StepperState { SwitchState sw; uint16_t at; uint8_t tries; };
struct PotState     { uint16_t smooth, sent; uint8_t isNew, unsent; };
struct TrimState    { uint16_t smooth, gauge, at; uint8_t isNew; int8_t went, way; uint8_t wrong, still; };

/** One 16-bit value from DCS. */
class Word {
  volatile uint16_t value_;
  volatile bool seen_;
public:
  const uint16_t address;
  Word(uint16_t a) : value_(0), seen_(false), address(a) {}
  void set(uint16_t value) { value_ = value; seen_ = true; } // called by the receiver's interrupt
  bool seen() const { return seen_; }
  uint16_t get() const { noInterrupts(); uint16_t v = value_; interrupts(); return v; }
};

/** Takes everything DCS sends and keeps what the sketch asked for. One listener for all values: with one each,
 *  the receiver's interrupt gets too long at the end of a frame, and the board can lose its place on the bus. */
class Listener : public DcsBios::ExportStreamListener {
  Word *words_ = nullptr, *end_ = nullptr;
public:
  Word frame{0xFFFE}; // DCS-BIOS counts its updates here
  Listener() : ExportStreamListener(0, 0xFFFE) {}
  template <size_t N> void watch(Word (&words)[N]) { words_ = words; end_ = words + N; }
  void onDcsBiosWrite(unsigned int address, unsigned int value) override {
    if (address == 0xFFFE) { frame.set(value); return; }
    for (Word *w = words_; w != end_; w++) if (w->address == address) { w->set(value); return; }
  }
};
static Listener listener;

inline bool send(const char *nameInFlash, const char *arg) {
  char name[48];
  strncpy_P(name, nameInFlash, sizeof name - 1);
  name[sizeof name - 1] = 0;
  return DcsBios::tryToSendDcsBiosMessage(name, arg); // false: the bus still holds the last message, try again later
}
inline bool send(const char *nameInFlash, uint16_t value) {
  char arg[6];
  return send(nameInFlash, utoa(value, arg, 10));
}
inline bool sendStep(const char *nameInFlash, const char *argInFlash) {
  char arg[12];
  strncpy_P(arg, argInFlash, sizeof arg - 1);
  arg[sizeof arg - 1] = 0;
  return send(nameInFlash, arg);
}

// ------------------------------------------------------------------ is DCS running?
static bool simRunning;

/** True once, 3 s after DCS starts to send. A pause of more than 5 s counts as a new start. */
inline bool missionStarted() {
  static uint16_t last;
  static uint32_t lastAt, since;
  static bool due;
  uint32_t now = millis();
  uint16_t frame = listener.frame.get();
  if (frame != last) {
    last = frame;
    lastAt = now;
    if (!simRunning) { simRunning = due = true; since = now; }
  } else if (simRunning && now - lastAt > 5000) simRunning = false;
  if (!due || now - since < 3000) return false;
  due = false;
  return SIMPIT_SYNC;
}

/** Four switches per call, in table order. While the bus is busy it waits at its place, so a guard always goes
 *  out before the switch under it, and one restless switch can't keep the others waiting. Reading goes on meanwhile,
 *  and what a switch said stays until it is sent: one short press can have twenty things to say. */
template <size_t N> void pollSwitches(const Switch (&table)[N], const Contact *contacts, SwitchState (&state)[N], bool all) {
  static uint8_t i, look;
  if (all) { i = 0; for (SwitchState &st : state) st.sent = UNKNOWN; }
  for (uint8_t n = N < 4 ? N : 4; n; n--) {
    SwitchState &st = state[look];
    if (st.held == UNKNOWN || st.held == st.sent) settle(fromFlash(table[look]), contacts, st);
    if (++look >= N) look = 0;
  }
  for (uint8_t n = N < 4 ? N : 4; n; n--) {
    const Switch s = fromFlash(table[i]);
    SwitchState &st = state[i];
    if (isMute(s, st.held)) st.sent = NONE;
    if (st.held != UNKNOWN && st.held != st.sent) {
      const uint16_t value = valueOf(s, contacts, st.held);
      const bool known = st.sent == UNKNOWN ? !SIMPIT_SYNC : !isMute(s, st.sent) && value == valueOf(s, contacts, st.sent);
      if (!known && !send(s.name, value)) return;
      st.sent = st.held;
    }
    if (++i >= N) i = 0;
  }
}
template <size_t N> void pollSteppers(const Stepper (&table)[N], const Contact *contacts, const Word *words, StepperState (&state)[N]) {
  for (uint8_t i = 0; i < N; i++) {
    const Stepper s = fromFlash(table[i]);
    StepperState &st = state[i];
    settle(s.sw, contacts, st.sw);
    if (st.sw.held == UNKNOWN || isMute(s.sw, st.sw.held) || !simRunning || !words[s.word].seen()) continue;
    if (st.sw.sent != st.sw.held) { st.sw.sent = st.sw.held; st.tries = 0; }
    const uint16_t want = valueOf(s.sw, contacts, st.sw.held), have = (words[s.word].get() & s.mask) >> s.shift;
    if (have == want) { st.tries = 0; continue; }
    // Not there yet: a step every 250 ms, and after 20 in vain only every 5 s.
    if ((uint16_t)(now16() - st.at) < (st.tries < 20 ? 250 : 5000)) continue;
    const char *name = s.other && (st.tries / 3 & 1) ? s.other : s.sw.name;
    if (!send(name, have < want ? "INC" : "DEC")) continue;
    st.at = now16();
    if (++st.tries == 26) st.tries = 20;
  }
}

// ------------------------------------------------------------------ pots, trims, encoders
/** One pot per call: a reading takes 0.1 ms. */
template <size_t N> void pollPots(const Pot (&table)[N], PotState (&state)[N], bool all) {
  static uint8_t turn;
  if (all) for (PotState &st : state) st.unsent = 1;
  const Pot p = fromFlash(table[turn]);
  PotState &st = state[turn];
  turn = (turn + 1) % N;
  const bool first = st.isNew;
  smoothen(st.smooth, readScaled(p.pin, p.from, p.to), st.isNew);
  const uint16_t v = toEnds(st.smooth);
  if (first && !SIMPIT_SYNC) { st.sent = v; st.unsent = 0; return; }
  const uint16_t diff = v > st.sent ? v - st.sent : st.sent - v;
  if ((st.unsent || diff >= 256) && send(p.name, v)) { st.sent = v; st.unsent = 0; }
}
/** Steps the trim in DCS until its gauge matches the pointer. Finds out by itself which way a step moves the gauge. */
template <size_t N> void pollTrims(const Trim (&table)[N], const Word *words, TrimState (&state)[N]) {
  static uint8_t turn;
  const Trim t = fromFlash(table[turn]);
  TrimState &st = state[turn];
  turn = (turn + 1) % N;
  if (st.isNew) { st.went = 0; st.way = 1; st.wrong = st.still = 0; }
  smoothen(st.smooth, readScaled(t.pin, t.from, t.to), st.isNew);
  if (!simRunning || !words[t.word].seen()) return;
  if ((uint16_t)(now16() - st.at) < (st.still < 40 ? 150 : 2000)) return;
  const uint16_t gauge = words[t.word].get();
  if (st.went) { // what did the last step do?
    const int32_t moved = (int32_t)gauge - st.gauge;
    if (moved > -64 && moved < 64) { if (st.still < 40) st.still++; }
    else {
      st.still = 0;
      if ((moved > 0) == (st.went > 0)) st.wrong = 0;
      else if (++st.wrong == 2) { st.way = -st.way; st.wrong = 0; }
    }
    st.went = 0;
  }
  const int32_t off = (int32_t)st.smooth - gauge;
  if (off > -512 && off < 512) { st.still = 0; return; }
  const int8_t up = off > 0 ? 1 : -1;
  const int16_t step = min(labs(off) / 2, 6400L) * up * st.way;
  char arg[8];
  itoa(step, arg + 1, 10);
  arg[0] = '+';
  if (!send(t.name, step < 0 ? arg + 1 : arg)) return;
  st.at = now16();
  st.gauge = gauge;
  st.went = up;
}
template <size_t N> void startEncoders(const Encoder (&table)[N], EncoderState (&state)[N]) {
  for (uint8_t i = 0; i < N; i++) { const Encoder e = fromFlash(table[i]); startEncoder(e.a, e.b, state[i]); }
}
template <size_t N> void pollEncoders(const Encoder (&table)[N], EncoderState (&state)[N]) {
  for (uint8_t i = 0; i < N; i++) {
    const Encoder e = fromFlash(table[i]);
    EncoderState &st = state[i];
    readEncoder(e.a, e.b, st);
    if (st.moved >= e.steps) { if (sendStep(e.name, e.more)) st.moved -= e.steps; }
    else if (st.moved <= -(int8_t)e.steps) { if (sendStep(e.name, e.less)) st.moved += e.steps; }
  }
}

// ------------------------------------------------------------------ lamps and meters
template <size_t N> void startLamps(const Lamp (&table)[N]) {
  for (uint8_t i = 0; i < N; i++) { uint8_t at = pgm_read_byte(&table[i].at); if (at & PIN) pinMode(at & ~PIN, OUTPUT); }
}
template <size_t N> void showLamps(const Lamp (&table)[N], const Word *words) {
  for (uint8_t i = 0; i < N; i++) {
    const Lamp l = fromFlash(table[i]);
    const bool on = words[l.word].get() & l.mask;
    if (l.at & PIN) { digitalWrite(l.at & ~PIN, on); continue; }
    const uint16_t bit = 1u << (l.at & 15);
    if (on) chipOut[l.at >> 4] |= bit; else chipOut[l.at >> 4] &= ~bit;
  }
}
template <size_t N> void startDimmers(const Dimmer (&table)[N]) {
  for (uint8_t i = 0; i < N; i++) pinMode(pgm_read_byte(&table[i].pin), OUTPUT);
}
template <size_t N> void showDimmers(const Dimmer (&table)[N], const Word *words) {
  for (uint8_t i = 0; i < N; i++) { const Dimmer d = fromFlash(table[i]); analogWrite(d.pin, words[d.word].get() >> 8); }
}

} // namespace simpit
