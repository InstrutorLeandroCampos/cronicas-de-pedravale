# Crônicas de Pedravale

RPG de aventura medieval em pixel art, no navegador. Jogue sozinho ou com até três amigos: um jogador hospeda a partida no próprio navegador e os outros entram com um código (P2P via WebRTC).

## Rodar

```sh
npm install
npm run dev        # abre em http://localhost:5173
npm test           # simulação + campanha inteira jogada por bots
npm run e2e        # 4 navegadores em co-op real (precisa de Playwright com Chromium)
npm run build      # gera dist/, um site estático
```

## Publicar no GitHub Pages

1. Suba o projeto para um repositório no GitHub, branch `main`.
2. Em **Settings > Pages**, escolha **Source: GitHub Actions**.
3. Cada push em `main` testa e publica (`.github/workflows/deploy.yml`).

`dist/` também funciona em Netlify, Cloudflare Pages, itch.io ou qualquer hospedagem estática com HTTPS.

## Como funciona

| Pasta | Papel |
|---|---|
| `src/sim` | Regras do jogo, sem rede nem tela. `data.ts` tem classes, inimigos, missões e preços; `world.ts` gera o mapa; `sim.ts` é a simulação a 30 passos/s |
| `src/net` | `host.ts` roda a simulação, `client.ts` prediz o próprio movimento e interpola o resto, `peer.ts` é o WebRTC |
| `src/client` | Desenho, arte gerada por código, som, controles, interface e saves |

O host decide tudo; convidados só enviam comandos. No modo solo você é o host de si mesmo, com o mesmo código. Se mudar mensagens de rede ou o mapa, aumente `PROTOCOL` em `data.ts`: versões diferentes não entram na mesma sala.

**Saves** ficam no navegador de cada um: um herói por classe para cada jogador, e a história com quem hospeda.

## Limites conhecidos

- **Se o host sai, a partida acaba** para todos (heróis ficam salvos). Não há migração de host.
- **Algumas redes bloqueiam P2P** (empresas, faculdades, parte das redes móveis). A solução é um servidor TURN, configurado em `VITE_TURN_URL`, `VITE_TURN_USER` e `VITE_TURN_PASS`. Esses valores vão no JavaScript público: use credenciais só para isso e com cota.
- **As salas usam o servidor público gratuito do PeerJS** só para apresentar os jogadores. Para não depender dele, rode `npx peerjs` numa máquina sua e defina `VITE_PEER_HOST`.
- Entre amigos: quem hospeda pode trapacear, e heróis salvos podem ser editados (com limites de nível e equipamento).
