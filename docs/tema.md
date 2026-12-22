# Tema: cores, fontes, logo e ícones (U42)

Tudo o que muda a cara do sistema fica em dois lugares. Para outra empresa, troque só estes arquivos.

## Cores e fontes: `web/src/index.css` (bloco `@theme static`)

- Cada cor é uma variável `--color-<nome>`; as telas usam as classes do Tailwind com o mesmo nome (`bg-amarelo`, `text-erro`, `bg-verde-fundo`…). Nenhum `.ts`/`.tsx` tem cor em hexadecimal (conferir com `grep -rn "#[0-9a-fA-F]\{6\}" web/src --include=*.tsx --include=*.ts`).
- A imagem do extrato (`web/src/lib/extratoImagem.ts`, desenhada em canvas) lê as mesmas variáveis em tempo de execução.
- A cor do topo do celular (`theme-color`) e do manifesto do PWA vem de `--color-escuro`, lida no build por `web/vite.config.ts`.
- Fontes: `--font-titulo` e `--font-texto` (os arquivos das fontes vêm de `@fontsource`, importados em `web/src/main.tsx`).
- Cores da marca de hoje: amarelo `--color-amarelo`, cinza-escuro `--color-escuro`, cinza-claro `--color-claro`. As outras são de etiquetas e avisos (verde = ok, laranja = em andamento, azul = a caminho, rosa = mensal com dia fixo, roxo = mensal sem dia fixo, vermelho = bloqueado).

## Logo e ícones: `web/public/marca/`

- `favicon.svg` (aba do navegador), `pwa-192.png` e `pwa-512.png` (ícone do app instalado; o de 512 também é o "maskable": deixe margem em volta do desenho).
- Os caminhos estão só em `web/vite.config.ts` (constante `MARCA`) e `web/index.html` (`%MARCA%`). Troque os arquivos mantendo os nomes.

## Nome da empresa e do responsável

Ficam no banco (tabela `empresa`, tela Configurações › Empresa) e, antes do login, nas variáveis de `web/.env.example` (U40, U41).
