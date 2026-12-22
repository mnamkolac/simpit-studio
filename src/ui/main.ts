import './style.css';
import type { AircraftPack } from '../generated/aircraft-pack';
import type { BoardDesign } from '../generated/board-design';
import type { BoardPack } from '../generated/board-pack';
import type { Profile } from '../generated/profile';
import { buildCatalog } from '../core/model';
import { target as bindings } from '../targets/bindings-sheet';
import { target as dcsBios } from '../targets/dcs-bios';
import { target as joystick } from '../targets/hid-joystick';
import { target as link } from '../targets/simpit-link';
import { target as parts } from '../targets/parts-list';
import { target as wiring } from '../targets/wiring-sheet';
import { importer as dcsBiosList } from '../importer/dcs-bios';
import { build } from '../targets/types';
import { simInfos } from '../link/names';
import { windowsPc } from '../pc/tauri';
import { startApp } from './app';

const aircraft = Object.values(import.meta.glob<AircraftPack>('/packs/aircraft/*.json', { eager: true, import: 'default' }));
const boards = Object.values(import.meta.glob<BoardPack>('/packs/boards/*.json', { eager: true, import: 'default' }));
const designs = Object.values(import.meta.glob<BoardDesign>('/packs/designs/*.json', { eager: true, import: 'default' }));
const profiles = Object.values(import.meta.glob<Profile>('/packs/profiles/*.json', { eager: true, import: 'default' }));
let store: Storage | null = null;
try { store = localStorage; } catch { /* blocked: choices last until the page closes */ }

const pc = windowsPc(), menu = aircraft.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
startApp(document.getElementById('app')!, buildCatalog(menu[0]!, boards, designs), store, [dcsBios, link, joystick, wiring, bindings, parts], { guide: true, packs: menu, importers: [dcsBiosList], profiles, sims: simInfos(dcsBiosList), ...(pc ? { workshop: pc.workshop } : {}), live: { ...(pc ? { io: pc.io } : {}), map: jobs => { const f = build(link, jobs).shared.find(x => x.path.endsWith('simpit-link.json')); return f ? JSON.parse(f.text) : null; } } });
