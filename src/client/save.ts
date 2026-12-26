import { CLASS_IDS, newHero, sanitizeHero, type ClassId, type Hero } from '../sim/data';
import { newWorldSave, sanitizeWorldSave, type WorldSave } from '../sim/sim';

const get = (k: string) => { try { return JSON.parse(localStorage.getItem('pedravale:' + k) ?? 'null'); } catch { return null; } };
const set = (k: string, v: unknown) => { try { localStorage.setItem('pedravale:' + k, JSON.stringify(v)); } catch { /* navegação privada: joga sem salvar */ } };

// Um herói por classe; a história pertence a quem hospeda.
export const loadHero = (c: ClassId): Hero | null => { const v = get('heroi:' + c); return v ? { ...sanitizeHero(v), cls: c } : null; };
export const saveHero = (h: Hero) => set('heroi:' + h.cls, h);
export const heroFor = (c: ClassId, name: string): Hero => ({ ...(loadHero(c) ?? newHero(name, c)), name });
export const loadWorld = (): WorldSave => sanitizeWorldSave(get('mundo'));
export const saveWorld = (w: WorldSave) => set('mundo', w);
export const resetWorld = () => saveWorld(newWorldSave());
export interface Prefs { name: string; cls: ClassId; sound: boolean }
export const loadPrefs = (): Prefs => { const v = get('prefs'); return { name: String(v?.name ?? '').slice(0, 14), cls: CLASS_IDS.includes(v?.cls) ? v.cls : 'guerreiro', sound: v?.sound !== false }; };
export const savePrefs = (p: Prefs) => set('prefs', p);
