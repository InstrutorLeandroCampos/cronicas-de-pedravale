import { defineConfig } from 'vite';

// base relativa: o mesmo build funciona em usuario.github.io/repo, domínio próprio ou subpasta.
export default defineConfig({ base: './', test: { include: ['tests/**/*.test.ts'], testTimeout: 120000 } } as any);
