// Dados de jogo: classes, inimigos, missões e falas. Ajuste de balanceamento é feito aqui.
export const TICK = 30;
export const DT = 1 / TICK;
export const TILE = 16;
export const MAX_PLAYERS = 4;
export const PROTOCOL = 1;
export const MAX_LEVEL = 15;
export const MAX_GEAR = 8;
export const MAX_POTIONS = 9;

export type ClassId = 'guerreiro' | 'arqueiro' | 'mago' | 'clerigo';
export interface ClassDef {
  name: string; desc: string; hp: number; dmg: number; speed: number; atkCd: number;
  melee: boolean; range: number; skill: string; skillDesc: string; skillCd: number;
}
export const CLASSES: Record<ClassId, ClassDef> = {
  guerreiro: { name: 'Guerreiro', desc: 'Aguenta a linha de frente com a espada.', hp: 130, dmg: 14, speed: 82, atkCd: 0.42, melee: true, range: 32, skill: 'Redemoinho', skillDesc: 'Gira a espada e empurra todos em volta.', skillCd: 6 },
  arqueiro: { name: 'Arqueiro', desc: 'Ataca rápido e de longe.', hp: 90, dmg: 11, speed: 92, atkCd: 0.45, melee: false, range: 210, skill: 'Leque de flechas', skillDesc: 'Cinco flechas que atravessam inimigos.', skillCd: 6 },
  mago: { name: 'Mago', desc: 'Frágil, mas com o maior dano.', hp: 80, dmg: 15, speed: 84, atkCd: 0.6, melee: false, range: 180, skill: 'Bola de fogo', skillDesc: 'Explode e queima um grupo inteiro.', skillCd: 7 },
  clerigo: { name: 'Clérigo', desc: 'Mantém o grupo vivo com o martelo sagrado.', hp: 110, dmg: 12, speed: 82, atkCd: 0.5, melee: true, range: 29, skill: 'Círculo de luz', skillDesc: 'Cura aliados próximos e fere inimigos.', skillCd: 9 },
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];

export type EnemyId = 'slime' | 'lobo' | 'goblin' | 'lanceiro' | 'esqueleto' | 'espectro' | 'grask' | 'malachar';
export interface EnemyDef {
  name: string; hp: number; dmg: number; speed: number; xp: number; gold: number;
  aggro: number; range: number; windup: number; cd: number; ranged?: boolean; boss?: boolean; size: number;
}
export const ENEMIES: Record<EnemyId, EnemyDef> = {
  slime: { name: 'Gosma', hp: 26, dmg: 7, speed: 36, xp: 9, gold: 3, aggro: 90, range: 26, windup: 0.5, cd: 1.3, size: 6 },
  lobo: { name: 'Lobo', hp: 38, dmg: 9, speed: 74, xp: 14, gold: 4, aggro: 120, range: 34, windup: 0.42, cd: 1.5, size: 6 },
  goblin: { name: 'Goblin', hp: 52, dmg: 12, speed: 60, xp: 17, gold: 7, aggro: 125, range: 24, windup: 0.4, cd: 1.1, size: 5 },
  lanceiro: { name: 'Goblin lanceiro', hp: 34, dmg: 10, speed: 52, xp: 18, gold: 8, aggro: 160, range: 130, windup: 0.6, cd: 2, ranged: true, size: 5 },
  esqueleto: { name: 'Esqueleto', hp: 74, dmg: 17, speed: 48, xp: 26, gold: 9, aggro: 130, range: 26, windup: 0.5, cd: 1.2, size: 5 },
  espectro: { name: 'Espectro', hp: 58, dmg: 16, speed: 44, xp: 30, gold: 12, aggro: 170, range: 140, windup: 0.65, cd: 2.1, ranged: true, size: 5 },
  grask: { name: 'Grask, o Quebra-Ossos', hp: 700, dmg: 22, speed: 56, xp: 160, gold: 90, aggro: 170, range: 38, windup: 0.6, cd: 1.3, boss: true, size: 9 },
  malachar: { name: 'Malachar, o Rei Lich', hp: 1700, dmg: 26, speed: 40, xp: 500, gold: 300, aggro: 200, range: 190, windup: 0.6, cd: 1.5, boss: true, size: 9 },
};
export const ENEMY_IDS = Object.keys(ENEMIES) as EnemyId[];

export type NpcId = 'brisa' | 'nilo' | 'duna' | 'tome';
export const NPCS: Record<NpcId, { name: string; role: string; idle: string }> = {
  brisa: { name: 'Brisa', role: 'Anciã da vila', idle: 'Pedravale respira de novo. As portas desta vila estarão sempre abertas para vocês.' },
  nilo: { name: 'Nilo', role: 'Curandeiro', idle: 'Uma poção na hora certa vale mais que dez espadas. Quer levar alguma?' },
  duna: { name: 'Duna', role: 'Ferreira', idle: 'Traga ouro e eu trago fio para essa lâmina. Negócio justo.' },
  tome: { name: 'Tomé', role: 'Pescador', idle: 'A leste da ponte a mata fecha. Se um amigo cair em combate, fique junto dele e segure E para levantá-lo.' },
};

export interface QuestDef {
  title: string; giver: NpcId; goal: string; kind: 'kill' | 'herb'; target?: EnemyId; count: number;
  offer: string; remind: string; done: string; xp: number; gold: number;
}
export const QUESTS: QuestDef[] = [
  { title: 'Praga gelatinosa', giver: 'brisa', goal: 'Derrote gosmas nos campos', kind: 'kill', target: 'slime', count: 8, xp: 50, gold: 40,
    offer: 'Que bom ver gente armada por aqui. As gosmas saíram da mata e estão comendo a nossa colheita. Podem limpar os campos ao redor da vila?',
    remind: 'Ainda há gosmas demais nos campos. Elas saltam: esperem o bote e contra-ataquem.',
    done: 'Os campos estão quietos outra vez. Mas gosmas não fogem à toa. Algo na floresta as assustou.' },
  { title: 'Ervas da lua', giver: 'nilo', goal: 'Colha ervas da lua na floresta', kind: 'herb', count: 6, xp: 90, gold: 60,
    offer: 'Três lenhadores voltaram da mata com uma febre que não conheço. Preciso de ervas da lua: elas brilham em azul, a leste da ponte. Cuidado com os lobos.',
    remind: 'Procurem o brilho azul entre as árvores, do outro lado do rio.',
    done: 'Isso vai baixar a febre. Os lenhadores falaram de um goblin enorme levando uma chave de osso. Brisa precisa saber disso.' },
  { title: 'A chave de osso', giver: 'brisa', goal: 'Derrote Grask no acampamento goblin', kind: 'kill', target: 'grask', count: 1, xp: 150, gold: 100,
    offer: 'Uma chave de osso? Então é verdade: Grask quer abrir a velha cripta. O acampamento dele fica ao sul da floresta. Tomem a chave antes que ele a use.',
    remind: 'Grask está no acampamento, ao sul da floresta. Quando o chão ficar vermelho, saiam de perto.',
    done: 'A chave de osso... fria como inverno. Meu avô ajudou a trancar aquela porta. Agora entendo por que a mata adoeceu.' },
  { title: 'O Rei Lich', giver: 'brisa', goal: 'Derrote Malachar no fundo da cripta', kind: 'kill', target: 'malachar', count: 1, xp: 400, gold: 300,
    offer: 'Malachar acordou, e a cripta não vai segurá-lo por muito tempo. Ela fica no cemitério, ao norte da floresta. Preparem-se com Duna e Nilo. Depois, acabem com isso.',
    remind: 'A cripta fica no cemitério ao norte. A chave de osso abre a porta.',
    done: 'Acabou. Depois de duzentos anos, Pedravale vai dormir sem medo. Vocês não são mais viajantes: são da nossa família.' },
];

export const xpFor = (lv: number) => 50 + (lv - 1) * 55;
export const gearCost = (g: number) => 40 + g * 35;
export const POTION_COST = 15;

export interface Hero { name: string; cls: ClassId; lv: number; xp: number; gold: number; potions: number; weapon: number; armor: number }
export const newHero = (name: string, cls: ClassId): Hero => ({ name, cls, lv: 1, xp: 0, gold: 0, potions: 3, weapon: 0, armor: 0 });

export const heroMaxHp = (h: Hero) => Math.round(CLASSES[h.cls].hp * (1 + 0.12 * (h.lv - 1)) + h.armor * 8);
export const heroDmg = (h: Hero) => CLASSES[h.cls].dmg * (1 + 0.1 * (h.lv - 1) + 0.15 * h.weapon);

export const cleanText = (v: unknown, max: number) =>
  String(v ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** O herói vem do navegador do convidado: nada nele é confiável. */
export function sanitizeHero(v: any): Hero {
  const int = (n: unknown, lo: number, hi: number) => {
    const k = Math.floor(Number(n));
    return Number.isFinite(k) ? Math.min(hi, Math.max(lo, k)) : lo;
  };
  const cls: ClassId = CLASS_IDS.includes(v?.cls) ? v.cls : 'guerreiro';
  const lv = int(v?.lv, 1, MAX_LEVEL);
  return {
    name: cleanText(v?.name, 14) || CLASSES[cls].name, cls, lv, xp: int(v?.xp, 0, xpFor(lv) - 1),
    gold: int(v?.gold, 0, 99999), potions: int(v?.potions, 0, MAX_POTIONS),
    weapon: int(v?.weapon, 0, MAX_GEAR), armor: int(v?.armor, 0, MAX_GEAR),
  };
}
