// Navegadores congelam timers de abas em segundo plano. Um Worker continua batendo,
// então a partida dos amigos não para quando o anfitrião troca de aba.
export function startClock(cb: () => void, ms: number): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }));
    const w = new Worker(url);
    let fallback = 0;
    w.onmessage = cb;
    w.onerror = () => { w.terminate(); fallback ||= window.setInterval(cb, ms); };
    return () => { w.terminate(); clearInterval(fallback); URL.revokeObjectURL(url); };
  } catch {
    const t = setInterval(cb, ms);
    return () => clearInterval(t);
  }
}
