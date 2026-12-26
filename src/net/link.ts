// Um Link é um canal de mensagens entre um cliente e o host. No solo é memória; em rede, WebRTC.
export interface Link {
  send(msg: unknown): void;
  close(): void;
  onMessage: (msg: any) => void;
  onClose: () => void;
}
export function localPair(): [Link, Link] {
  const mk = (): Link => ({ send() {}, close() {}, onMessage() {}, onClose() {} });
  const a = mk(), b = mk();
  // cópia para que solo e rede tenham a mesma semântica
  a.send = m => b.onMessage(JSON.parse(JSON.stringify(m)));
  b.send = m => a.onMessage(JSON.parse(JSON.stringify(m)));
  a.close = () => b.onClose(); b.close = () => a.onClose();
  return [a, b];
}
