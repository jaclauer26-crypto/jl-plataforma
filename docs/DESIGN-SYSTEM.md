# Design System oficial · V01.1

Referência aprovada: proposta visual V01.1, revisão 4, com a composição para celular (03/12/2026).
Fonte única no código: `public/assets/css/estudio.css` (tokens em `:root`) e os auxiliares de `public/assets/js/ui.js`.

## Cores (tokens)

| Token | Valor | Uso |
| --- | --- | --- |
| `--g0` | #1B252A | Grafite profundo: navegação, cabeçalho, menu inferior |
| `--g1` | #253238 | Grafite oficial: fundo |
| `--g2` | #2D3C42 | Grafite azulado: cartões, campos |
| `--g3` | #34464D | Cinza mineral: superfícies secundárias |
| `--pet` | #426B75 | Petróleo: ações principais, item ativo |
| `--pet-t` | #9BC0C9 | Petróleo claro: links, itálicos de destaque, linhas |
| `--mar` / `--mar-2` / `--mar-3` | #F5F3EE · 84% · 66% | Texto principal e secundários |
| `--verm` | #D52D38 | Vermelho: só detalhes (linha da marca, marcador ativo, obrigatório, novo) |
| `--ok` `--at` `--al` | #8CC7A6 · #E7C27A · #F09A9F | Certo · atenção · alerta |

Contraste: texto marfim sobre grafite passa AA; vermelho nunca é usado para texto corrido.

## Tipografia
- Títulos: Bodoni Moda (`--f-disp`), peso 400; destaque com `<em>` em itálico `--pet-t`. `.titulo` 46 px (celular `clamp(28px, 8.4vw, 36px)`).
- Texto: Hanken Grotesk (`--f-txt`), 15 px, altura 1,5. Etiquetas (`.etiqueta`) 11 px, maiúsculas, espaçamento .14em.

## Marca e linhas orgânicas
- Logomarca original sem alterações; nas telas escuras usa `assets/img/logo-fundo-escuro.png` (versão aprovada na proposta).
- `desenharMarca(alvo, 'adm' | 'cli', { revelar, href, ja })` desenha logo e linhas num único SVG. As linhas nascem da ponta do sublinhado vermelho (72,06% × 85,32% do desenho), sobem para a direita e ondulam (17 a 24 s por ciclo). A linha vermelha continua o sublinhado.
- Tamanhos: computador `adm` 268 px de logo (cabeçalho 232 px), `cli` 340 px (300 px). Celular: `adm` 50% da largura até 196 px; `cli` 58% até 232 px; margem de 16 px. A marca nunca é cortada.
- `revelar`: a logo aparece da esquerda para a direita (1,6 s) e as linhas se desenham (2,2 s), só na primeira abertura.

## Componentes (classes)
- Botões `.btn` + `.btn-pri` (petróleo), `.btn-sec` (contorno), `.btn-ter` (texto); cápsula, seta em círculo `.seta`, fio que se desenha no hover. Use `btn(tipo, rótulo, opções)`. Altura mínima 44 px (toque).
- Campos `.campo > label + .entrada > input`; ajuda `.ajuda`; erro via `mostrarErros()` (borda e mensagem `--al`).
- Escolhas: `.chips/.chip`, `.opcs/.opc`, `.alternar` (interruptor), `.check`.
- Situação: `.pill` + `ok | at | al | info | neutro | novo`.
- Blocos `.bloco` (cabeçalho `.bloco-cab`, corpo `.bloco-corpo`), grupos numerados `.grupo-f`, avançado `details.avanc`.
- Navegação: `.adm-nav .nav` com `.marcador` deslizante; `.abas` com indicador `posicionarAbas()`; `.migalhas`; `.filtros`.
- Indicadores `.kpi` com `sparkline()` e `contar()`; listas `.hist`, `.lista-proj`, `.rev-lista`; tabelas `.tab` dentro de `.tab-rol` (rolagem própria).
- Janelas: `dialogo()`, `confirmar()`; aviso flutuante `aviso()`; painel lateral `.folha`; menu de baixo `.menu-mais`.
- Briefing: `campo()/lerCampo()/formatar()` em `formulario.js` (o mesmo desenho no cliente, no painel e na prévia do editor), `.etapas`, `.salvo`, `.rodape-acao` (fixa embaixo).

## Movimento
- `.entra` (0,7 s, sobe 8 px) com atrasos `.entra-2/3/4`; conteúdo das páginas desliza 14 px (0,6 s); curva `--ease`.
- Contadores sobem até o valor (0,9 s); marcador do menu desliza entre itens.
- `prefers-reduced-motion`: animações desligadas e linhas paradas.

## Celular (até 760 px, `compacto()`)
- Uma coluna; menu inferior `.barra-abas` (painel: 4 atalhos + Mais; cliente: 4 atalhos); `.rodape-acao` fica acima dele.
- Margens `--gut`/`--gut-d` respeitam as bordas do iPhone (`env(safe-area-inset-*)`); `100dvh` para a barra do Safari.
- Ao mudar a largura (girar), só o cabeçalho é redesenhado (`acompanharLargura`); formulários não são tocados.
- Validado em 375, 390, 393 e 430 px e no computador a 1440 px.
- Campos (`input`, `select`, `textarea`) com 16 px no celular e em telas de toque (`@media (max-width: 760px), (pointer: coarse)`); o código de 6 dígitos continua 24 px. Abaixo de 16 px o Safari do iPhone amplia a página ao tocar no campo e a ampliação continua após o login (tela mais larga, menu inferior cortado). Computador com mouse continua 15 px. O zoom manual não é bloqueado (sem `maximum-scale`/`user-scalable=no`), por acessibilidade. (PR #9, 22/12/2026)

## Regras
1. Não alterar a logomarca. 2. Vermelho só em detalhes. 3. Uma ação principal por tela. 4. Toda ação destrutiva pede confirmação com `perigo: true`. 5. Nada de cor ou tamanho fixo fora dos tokens.
