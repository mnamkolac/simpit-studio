"""One-off: p51map (data.py, boards.py, render.py, build.py texts) + DCS-BIOS P-51D.json -> packs/.

Run it on a COPY of p51map, never on the original (Python would write __pycache__ there):
    python port_p51map.py <copy of p51map> <P-51D.json> <packs folder>
The packs are the source from now on; this stays only as a record of how they were made.
"""
import json, os, re, sys
sys.path.insert(0, sys.argv[1])
from data import BOARDS, CONTROLS, LIGHTS, XH
from boards import KINDS, NEEDS, GNOTE, GROUP_NAMES, BAR_ORDER, SPARE_LINES
from render import ZONES, ZONE_SLOTS, PANELS, GAUGES, INFO

OUT = sys.argv[3]
SLUG = {'SimPanel28': 'simpanel28', 'SimPanel56': 'simpanel56', 'Pro Micro': 'pro-micro', 'BU0836X': 'bu0836x',
        'SimPanel28x': 'simpanel28-ribbon', 'SimPanel56x': 'simpanel56-ribbon'}
STATUS = {'wired': 'wired', 'mech': 'mechanical', 'dummy': 'not-simulated', 'implied': 'implied', 'nopin': 'no-pin'}
ZONE_NAME = {'left': 'Left console', 'front': 'Front', 'right': 'Right console'}


def fmt(v, ind=''):
    one = json.dumps(v, ensure_ascii=False)
    if not isinstance(v, (dict, list)) or len(one) + len(ind) < 170:
        return one
    i2 = ind + '  '
    if isinstance(v, list):
        return '[\n' + ',\n'.join(i2 + fmt(x, i2) for x in v) + f'\n{ind}]'
    return '{\n' + ',\n'.join(f'{i2}{json.dumps(k)}: {fmt(x, i2)}' for k, x in v.items()) + f'\n{ind}}}'


def write(path, v):
    p = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(fmt(v) + '\n')


def clean(d):
    return {k: v for k, v in d.items() if v not in (None, '', [], {})}


# ---------------------------------------------------------------- aircraft
SIG_KIND = {'selector': 'selector', 'discrete_dial': 'selector', 'limited_dial': 'dial', 'analog_dial': 'endless-dial', 'led': 'indicator',
            'analog_gauge': 'gauge', 'display': 'text', 'radio': 'text', 'metadata': 'other', 'action': 'action'}


def signal(v):
    w = {}
    for i in v['inputs']:
        k = i['interface']
        if k == 'set_state':
            w['setMax'] = i['max_value']
        elif k == 'fixed_step':
            w['step'] = True
        elif k == 'variable_step':
            w['relativeStep'] = i['suggested_step']
        elif k == 'action':
            w.setdefault('actions', []).append(i['argument'])
        elif k == 'set_string':
            w['text'] = True
    s = dict(kind=SIG_KIND.get(v['control_type'], 'other'), text=v['description'], group=v['category'])
    if w:
        s['write'] = w
    o = next((o for o in v['outputs'] if o['type'] == 'integer'), None)
    if o:
        s['read'] = clean(dict(max=o['max_value'], positions=v.get('positions')))
        s['read']['native'] = dict(address=o['address'], mask=o['mask'], shift=o['shift_by'])
    return s


J = json.load(open(sys.argv[2], encoding='utf-8'))
signals = {k: signal(v) for d in J.values() for k, v in d.items()}

need = {n['key']: n for n in NEEDS}


def contact(n):
    c = dict(key=n['key'], type=n['type'], text=n['value'], slot=n['slot'])
    if n['cid'] is None:
        c['label'] = n['label']
    if n['dcsid']:
        c['signal'] = n['dcsid']
    if n['hid']:
        c['hid'] = 'prefer' if n['dcsid'] else 'only'
        c['hidText'] = n['dcs']
    if n['cid'] == 'wingspan':
        c['optional'] = True
    return c


controls = []
for c in CONTROLS:
    ns = [n for n in NEEDS if n['cid'] == c['id']]
    note = c['note']
    d = dict(id=c['id'], label=c['label'], panel=c['panel'], status=STATUS[c['status']], signals=c['dcs'], positions=c['pos'], note=note,
             noteOtherBoard=GNOTE.get(c['id']), contacts=[contact(n) for n in ns])
    g = next((x for x in c['dcs'] if x.endswith('_TRIM_G')), None)
    if g:
        d['logic'] = [dict(mode='follow', signal=ns[0]['dcsid'], readback=g, contact=ns[0]['key'])]
    dr = dict(symbol=c['sym'], x=c['x'], y=c['y'])
    if c['tag']:
        dr['tag'] = c['tag']
    dr.update(c['draw'])
    d = clean(d)
    d['draw'] = dr
    controls.append(d)

STY = {'p': 'panel', 'f': 'floor', 'd': 'dummy', 'ip': 'instrument'}
panels = []
for z, pid, x, y, w, h, title, style in PANELS:
    p = clean(dict(id=pid, name=title or {'ip': 'Instrument panel', 'gearlt': 'Gear lights'}[pid], title=title, zone=z, style=STY[style], rect=[x, y, w, h]))
    if style == 'ip':
        p['plaque'] = dict(title='INSTRUMENT PANEL', text='gauges run on the ESP32 nodes, not on this map')
        p['gauges'] = [dict(x=a, y=b, r=r, label=t) for a, b, r, t in GAUGES]
    panels.append(p)

zones = []
for z, Z in ZONES.items():
    d = dict(id=z, name=ZONE_NAME[z], title=Z['title'], w=Z['w'], h=Z['h'], slots=list(ZONE_SLOTS[z]))
    if Z['fwd']:
        d['forward'] = dict(text=Z['fwd'], x=Z['fwdx'], anchor=Z['anchor'])
    if z == 'front':
        d['extras'] = [dict(text='GEAR LIGHTS · PRESS TO TEST', x=690, y=551, size=9.5), dict(frame=[690, 805, 200, 140]),
                       dict(text='ROCKETS', x=790, y=822, size=9, dim=True)]
    d['notes'] = []
    for zz, x, y, w, lines in INFO:
        if zz != z:
            continue
        L = []
        for i, (b, pin, txt) in enumerate(lines):
            e = dict(text=txt)
            if b and pin:
                e['contact'] = next(n['key'] for n in NEEDS if n['slot'] == b and n['preset'] == pin)
            elif b:
                e['board'] = b
            elif (z, i) in SPARE_LINES:
                e['spare'] = SPARE_LINES[(z, i)]
            L.append(e)
        d['notes'].append(dict(x=x, y=y, w=w, lines=L))
    zones.append(d)

html = open(os.path.join(sys.argv[1], 'build.py'), encoding='utf-8').read()


def md(s):
    s = re.sub(r'</?b>', '**', s)
    assert '<' not in s, s
    return s


rules_html = html.split('<h2>Rules this map follows</h2>')[1]
rules = [md(x) for x in re.findall(r'<li>(.*?)</li>', rules_html.split('<h3 class="rh">')[0])]
unwired = re.search(r'<p>(Everything else in the DCS-BIOS.*?)</p>', html).group(1)
sources = re.search(r'<footer><div class="wrap">(.*?)</div>', html).group(1)

aircraft = {
    '$schema': '../../schemas/aircraft-pack.schema.json',
    'format': 'simpit-aircraft-pack', 'version': 1, 'id': 'p-51d', 'name': 'P-51D Mustang', 'shortName': 'P-51D', 'title': 'P-51D panel I/O map',
    'sim': dict(id='dcs', name='DCS', link='DCS-BIOS'),
    'source': dict(kind='dcs-bios-json', module='P-51D', imported='2026-12-22'),
    'texts': dict(intro="IFF, homing and Detrola are left out because DCS doesn't simulate them. Draft 3, 21 Dec 2026.", unwired=unwired, rules=rules, sources=sources,
                  drawingNote='Schematic, not to scale · draft 3, 21 Dec 2026'),
    'slots': [clean(dict(id=b, name=B['name'], where=B['where'], color=B['color'], ink=B['ink'], link=B['link'])) for b, B in BOARDS.items()],
    'zones': zones, 'panels': panels, 'controls': controls,
    'lights': [contact(n) for n in NEEDS if n['cid'] is None],
    'presets': [dict(id='draft-2', name='draft 2', boardsText="five boards, one of them the throttle quadrant's own USB controller",
                     boards={b: SLUG[B['kind']] for b, B in BOARDS.items()}, pins={n['key']: n['preset'] for n in NEEDS if n['preset']})],
    'signals': signals,
}
write('aircraft/p-51d.json', aircraft)

# ---------------------------------------------------------------- boards
XH_NOTE = '5 V, signal, GND. A switch here needs a 1 kΩ pull-up at the switch. Never 24 V.'
SW5 = '5 V input with the internal pull-up: a new switch.'
JOY = 'Joystick button: bind it in DCS controls.'
AXIS = 'HID axis: bind it in DCS controls where the module offers an axis for it.'
HINTS = {
    'xh': {t: '5 V XH input: new switch only, 1 kΩ pull-up at the switch.' for t in ('sw', 'swp')},
    'mcu': dict(led='LED through a series resistor; add a transistor above about 20 mA.', lamp='Drive the lamp through a logic-level MOSFET.', sw=SW5, swp=SW5),
    'axis': dict(an=AXIS, ax=AXIS),
    'btn': dict(sw=JOY, swp=JOY, enc="Set this input pair as an encoder in Leo Bodnar's utility."),
}
ABOUT = {
    'SimPanel28': '**SimPanel28:** 28 inputs at 24 V for any switch, 7 XH pins at 5 V, 2 encoder headers, 4 LED outputs, 2 light channels.',
    'SimPanel56': '**SimPanel56:** the same as the SimPanel28 but 56 inputs at 5 V and 8 LED outputs.',
    'Pro Micro': re.search(r'<li>(<b>Bare Pro Micro:</b>.*?)</li>', html).group(1),
    'BU0836X': re.search(r'<li>(<b>Leo Bodnar BU0836X:</b>.*?)</li>', html).group(1),
    'SimPanel28x': '**SimPanel on the J31 ribbon:** a second board that adds switch plugs and LED outputs only.',
}
ENC = {'J28': ('D14', 'D15'), 'J29': ('D16', 'D9')}


def at(p):
    if p['g'] == 'mcu':
        return dict(on='mcu', pin=p['id'])
    if p['g'] == 'xh':
        return dict(on='mcu', pin=p['bit'].split(' ')[0])
    if p['g'] == 'enc':
        return dict(on='mcu-pair', a=ENC[p['id']][0], b=ENC[p['id']][1])
    if p['g'] == 'light':
        return dict(on='mcu', pin=p['bit'].split(' ')[1])
    if p['g'] in ('plug', 'ind'):
        chip, bit = p['bit'].split(' · ')[1].split(' ')
        return dict(on='chip', chip=chip, bit=bit)
    if p['g'] == 'axis':
        return dict(on='hid', axis=p['sw'])
    return dict(on='hid', button=int(p['sw'][3:]))


WIRE = dict(xh=XH_NOTE, ind='5 V on/off, 330 Ω on the board', light='12–24 V lights supply, up to 1 A')


def row(r):
    return dict(pin=r['p']) if 'p' in r else dict(fixed=r['f'], text=r['x'])


for order, (k, K) in enumerate(KINDS.items(), 1):
    sp, exp, sp56 = k.startswith('SimPanel'), K['exp'], '56' in k
    groups = []
    for g in BAR_ORDER:
        if any(p['g'] == g for p in K['pins']):
            G = dict(id=g, name=GROUP_NAMES[g])
            if g in K['collapse']:
                G['collapse'] = True
            if g == 'plug' and not sp56:
                G['switchText'] = '24 V switch'
            if g in HINTS:
                G['hints'] = HINTS[g]
            groups.append(G)
    b = {'$schema': '../../schemas/board-pack.schema.json', 'format': 'simpit-board-pack', 'version': 1, 'id': SLUG[k], 'aliases': [k], 'order': order,
         'label': K['label'], 'short': K['short'], 'desc': K['desc'], 'volts': K['volts'], 'link': K['link'], 'note': K['note']}
    if k in ABOUT:
        b['about'] = md(ABOUT[k])
    b['role'] = 'expansion' if exp else 'main'
    if exp:
        b['expands'] = ['simpanel28', 'simpanel56']
    b['targets'] = ['bindings-sheet'] if K['hidonly'] else ['dcs-bios', 'hid-joystick'] if k == 'Pro Micro' else ['dcs-bios']
    if not exp and not K['hidonly']:
        b['mcu'] = dict(chip='ATmega32U4', fqbn='arduino:avr:leonardo', flash=28672, ram=2560)
    b['links'] = {} if exp else dict(usbHid=True) if K['hidonly'] else dict(usbSerial=True, usbHid=True) if k == 'Pro Micro' \
        else dict(usbSerial=True, rs485=dict(txEnable='D7'))
    if sp:
        known = {} if exp else {'U2': '0x20', 'U3': '0x21'}   # from the project brief; the rest is not known yet
        b['chips'] = [dict(id=c, type='mcp23017', address=known.get(c), iodir=['0x7F', '0x7F'], closedReads=None)
                      for c in (('U2', 'U3', 'U7', 'U8') if sp56 else ('U2', 'U3'))]
    b['runs'] = [r'^AX\d+$', r'^IN\d+$'] if K['hidonly'] else [r'^[A-H]\d$'] if k == 'Pro Micro' else [r'^[A-H]\d$', r'^J2\d$']
    b['groups'] = groups
    b['pins'] = [clean(dict(id=p['id'], group=p['g'], text=p['bit'], short=p['sw'], caps=p['caps'], wire=WIRE.get(p['g']), at=at(p))) for p in K['pins']]
    b['pairs'] = [p['pins'] for p in K['pairs']]
    if K['diag']['kind'] == 'pm':
        b['diagram'] = dict(kind='two-sided', name='PRO MICRO', left=[row(r) for r in K['diag']['left']], right=[row(r) for r in K['diag']['right']])
    else:
        b['diagram'] = dict(kind='blocks', blocks=[clean(dict(title=x['t'], sub=x['s'], rows=[row(r) for r in x['rows']])) for x in K['diag']['blocks']])
    write(f'boards/{SLUG[k]}.json', b)

print(len(controls), 'controls,', len(NEEDS), 'contacts,', len(signals), 'signals,', len(KINDS), 'boards')
