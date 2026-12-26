// Conexão P2P por WebRTC. O servidor de sinalização só apresenta os navegadores; depois os dados vão direto entre eles.
import { Peer, type DataConnection, type PeerOptions } from 'peerjs';
import type { Link } from './link';

const PREFIX = 'pedravale-v1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem letras que se confundem
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => ALPHABET[b % ALPHABET.length]).join('');

function options(): PeerOptions {
  const env = import.meta.env, iceServers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (env.VITE_TURN_URL) iceServers.push({ urls: env.VITE_TURN_URL, username: env.VITE_TURN_USER, credential: env.VITE_TURN_PASS });
  const o: PeerOptions = { debug: 0, config: { iceServers } };
  if (env.VITE_PEER_HOST) Object.assign(o, { host: env.VITE_PEER_HOST, port: Number(env.VITE_PEER_PORT || 443), path: env.VITE_PEER_PATH || '/', secure: env.VITE_PEER_SECURE !== 'false' });
  return o;
}

function wrap(c: DataConnection): Link {
  let dead = false;
  const link: Link = {
    send(m) {
      // snapshots velhos não valem a fila: se a conexão engasgou, pula
      if (!c.open || ((m as any).t === 's' && !(m as any).ev?.length && (c.dataChannel?.bufferedAmount ?? 0) > 64000)) return;
      try { c.send(JSON.stringify(m)); } catch { end(); }
    },
    close() { c.close(); },
    onMessage() {}, onClose() {},
  };
  const end = () => { if (!dead) { dead = true; link.onClose(); } };
  c.on('data', d => {
    if (typeof d !== 'string' || d.length > 100000) return;
    let m; try { m = JSON.parse(d); } catch { return; }
    link.onMessage(m);
  });
  c.on('close', end); c.on('error', end);
  c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') end(); });
  return link;
}

const explain = (type: string) => ({
  'peer-unavailable': 'Não encontrei essa sala. Confira o código e se o anfitrião ainda está jogando.',
  'browser-incompatible': 'Este navegador não permite conexões P2P (WebRTC).',
  'network': 'Sem acesso ao servidor de salas. Verifique sua internet.',
  'server-error': 'O servidor de salas não respondeu. Tente de novo em instantes.',
} as Record<string, string>)[type] ?? 'Não foi possível conectar. Tente de novo.';

export interface Room { code: string; close(): void }

export function openRoom(onGuest: (l: Link) => void): Promise<Room> {
  return new Promise((ok, fail) => {
    const attempt = (left: number) => {
      const code = newCode(), peer = new Peer(PREFIX + code, options());
      let live = false, closed = false;
      const timer = setTimeout(() => { if (!live) { peer.destroy(); fail(new Error(explain('network'))); } }, 15000);
      peer.on('open', () => { if (live) return; live = true; clearTimeout(timer); ok({ code, close() { closed = true; peer.destroy(); } }); });
      peer.on('connection', c => c.on('open', () => onGuest(wrap(c))));
      // cair da sinalização não derruba quem já joga; só religa para novos amigos poderem entrar
      peer.on('disconnected', () => { if (live && !closed) setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000); });
      peer.on('error', e => {
        if (live) return;
        clearTimeout(timer); peer.destroy();
        if (e.type === 'unavailable-id' && left > 0) attempt(left - 1); else fail(new Error(explain(e.type)));
      });
    };
    attempt(3);
  });
}

export function joinRoom(code: string): Promise<Link> {
  return new Promise((ok, fail) => {
    const peer = new Peer(options());
    let done = false;
    const stop = (why: string) => { if (!done) { done = true; clearTimeout(timer); peer.destroy(); fail(new Error(why)); } };
    const timer = setTimeout(() => stop('A conexão direta não se formou. A rede de um de vocês pode bloquear P2P; tentem outra rede, como a do celular.'), 20000);
    peer.on('error', e => stop(explain(e.type)));
    peer.on('open', () => {
      // sem ordem garantida: um pacote perdido não segura os seguintes (o jogo numera tudo)
      const c = peer.connect(PREFIX + cleanCode(code), { reliable: false, serialization: 'raw' });
      c.on('open', () => {
        if (done) return;
        done = true; clearTimeout(timer);
        const l = wrap(c), close = l.close;
        l.close = () => { close(); setTimeout(() => peer.destroy(), 300); };
        ok(l);
      });
    });
  });
}
