// SimPit support code: switches, encoders and pots as a USB game controller.
// Needs a board with USB in its chip (ATmega32U4) and the library "Joystick" 2.1.1 by Matthew Heironimus.
#pragma once
#include <Joystick.h>
#include "simpit_io.h"

#ifndef SIMPIT_BUTTON_MS
#define SIMPIT_BUTTON_MS 15 // a push button counts sooner than a selector
#endif
#ifndef SIMPIT_PULSE_MS
#define SIMPIT_PULSE_MS 40 // an encoder step is a button press this long, and as long a pause; the sim looks once per picture
#endif

namespace simpit {

// Buttons use the tables of the other switches: the value of a contact is its button number, and `rest` is the button
// that is held while no contact is closed (0 = none).
enum : uint8_t { AXIS_X, AXIS_Y, AXIS_Z, AXIS_RX, AXIS_RY, AXIS_RZ };
struct Axis          { uint8_t pin; uint16_t from, to; uint8_t axis; }; // raw readings at 0 and at full
struct ButtonEncoder { uint8_t a, b, steps, less, more; };              // signal changes per detent, button numbers

struct AxisState          { uint16_t smooth, sent; uint8_t isNew; };
struct ButtonEncoderState { EncoderState turn; uint8_t held; uint16_t at; };

static bool joystickChanged = true;

inline void setButton(Joystick_ &stick, uint8_t number, bool on) {
  if (!number) return;
  stick.setButton(number - 1, on);
  joystickChanged = true;
}
inline void startJoystick(Joystick_ &stick) {
  // up to 32767: the library multiplies by 65535 in 32 bits
  stick.setXAxisRange(0, 32767);  stick.setYAxisRange(0, 32767);  stick.setZAxisRange(0, 32767);
  stick.setRxAxisRange(0, 32767); stick.setRyAxisRange(0, 32767); stick.setRzAxisRange(0, 32767);
  stick.begin(false);
}
/** One report for all changes, at most every 5 ms. */
inline void sendJoystick(Joystick_ &stick) {
  static uint16_t at;
  if (!joystickChanged || (uint16_t)(now16() - at) < 5 || !USBDevice.configured()) return;
  at = now16();
  joystickChanged = false;
  stick.sendState();
}

template <size_t N> void pollButtons(Joystick_ &stick, const Switch (&table)[N], const Contact *contacts, SwitchState (&state)[N]) {
  static uint8_t i;
  for (uint8_t n = N < 4 ? N : 4; n; n--) {
    const Switch s = fromFlash(table[i]);
    SwitchState &st = state[i];
    settle(s, contacts, st, s.count == 1 && !s.rest ? SIMPIT_BUTTON_MS : SIMPIT_DEBOUNCE_MS);
    if (st.held != UNKNOWN && st.held != st.sent) {
      if (st.sent != UNKNOWN) setButton(stick, valueOf(s, contacts, st.sent), false);
      setButton(stick, valueOf(s, contacts, st.held), true);
      st.sent = st.held;
    }
    if (++i >= N) i = 0;
  }
}
/** One pot per call: a reading takes 0.1 ms. */
template <size_t N> void pollAxes(Joystick_ &stick, const Axis (&table)[N], AxisState (&state)[N]) {
  static uint8_t turn;
  const Axis a = fromFlash(table[turn]);
  AxisState &st = state[turn];
  turn = (turn + 1) % N;
  const bool first = st.isNew;
  smoothen(st.smooth, readScaled(a.pin, a.from, a.to), st.isNew);
  const uint16_t v = toEnds(st.smooth), diff = v > st.sent ? v - st.sent : st.sent - v;
  if (!first && diff < 96 && !(diff && (v == 0 || v == 65535))) return;
  st.sent = v;
  joystickChanged = true;
  const int32_t value = v >> 1;
  switch (a.axis) {
    case AXIS_X: stick.setXAxis(value); break;
    case AXIS_Y: stick.setYAxis(value); break;
    case AXIS_Z: stick.setZAxis(value); break;
    case AXIS_RX: stick.setRxAxis(value); break;
    case AXIS_RY: stick.setRyAxis(value); break;
    default: stick.setRzAxis(value);
  }
}
template <size_t N> void startButtonEncoders(const ButtonEncoder (&table)[N], ButtonEncoderState (&state)[N]) {
  for (uint8_t i = 0; i < N; i++) {
    const ButtonEncoder e = fromFlash(table[i]);
    startEncoder(e.a, e.b, state[i].turn);
    state[i].held = 0;
    state[i].at = 0;
  }
}
/** Every detent presses its button once. Steps made during a press wait their turn. */
template <size_t N> void pollButtonEncoders(Joystick_ &stick, const ButtonEncoder (&table)[N], ButtonEncoderState (&state)[N]) {
  for (uint8_t i = 0; i < N; i++) {
    const ButtonEncoder e = fromFlash(table[i]);
    ButtonEncoderState &st = state[i];
    readEncoder(e.a, e.b, st.turn);
    if ((uint16_t)(now16() - st.at) < SIMPIT_PULSE_MS) continue;
    if (st.held) { setButton(stick, st.held, false); st.held = 0; st.at = now16(); continue; }
    if (st.turn.moved >= e.steps) { st.held = e.more; st.turn.moved -= e.steps; }
    else if (st.turn.moved <= -(int8_t)e.steps) { st.held = e.less; st.turn.moved += e.steps; }
    else continue;
    setButton(stick, st.held, true);
    st.at = now16();
  }
}

} // namespace simpit
