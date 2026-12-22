# Checklist de testes (ambiente de teste)

A checklist da V01.1 para validação está no documento "Entrega V01.1" (seção 5). Abaixo, a checklist da V01, que continua valendo.

## V01.1 · automáticos (03/12/2026)
- [x] 8 regras + 14 API V01 + 14 API V01.1, todos passando; TypeScript sem erros.
- [x] Todas as telas do painel e da área do cliente no Chromium a 1440 px e iPhone emulado a 375, 390, 393 e 430 px: sem erros de console, sem rolagem lateral, marca inteira.

## V01.1 · iPhone sem ampliação (PR #9, 22/12/2026)
- [x] Automáticos: `npm test`, `test:api`, `test:v011`, `tsc`.
- [x] Simulação iPhone 15 Pro: campos de entrada, código, painel e briefing com ≥16 px; código 24 px; sem rolagem lateral.
- [x] Computador 1440×900: campos 15 px, telas iguais às anteriores.
- [ ] iPhone físico (Safari): entrar pelo e-mail e código, ver que a tela não amplia, avatar e cartões inteiros, menu inferior com ícones e rótulos; zoom com dois dedos continua funcionando.

# V01

Marque cada item em notebook, iPad, iPhone e Android. Dados de teste apenas, nunca dados reais de clientes.

## Automáticos (já executados)
- [x] 8 testes de regras: fórmulas da calculadora (inclui o exemplo do PDF: 41,53/h), validações, parcelas, briefing sem duplicidade, condições, pontuação.
- [x] 13 testes de API: login, CSRF, isolamento entre clientes, dados internos ocultos, anexos falsos recusados, editor e versões, catálogo, configurações, lixeira, auditoria, backup, limite de pedidos de código.
- [x] Fluxo completo no navegador (iPhone 13, Pixel 7 e notebook 1366 px): cadastro, briefing de 5 etapas, anexo, envio, painel, precificação, todas as telas sem rolagem horizontal nem erros.
- [x] Backup exportado e restaurado num banco separado com as mesmas contagens.

## Área do cliente
- [ ] Entrar com e-mail novo: pede nome e aceite da política; sem aceite, não entra.
- [ ] Código errado mostra tentativas restantes; após 5 erros, exige novo código.
- [ ] Só aparecem serviços marcados como disponíveis e visíveis.
- [ ] Selecionar Sites + Landing page: perguntas em comum aparecem uma única vez.
- [ ] Nome e e-mail já vêm preenchidos no briefing.
- [ ] "Prazo: Data específica" mostra a pergunta da data; outra opção a esconde.
- [ ] Avançar com obrigatória vazia mostra o erro no campo.
- [ ] "Salvo às…" aparece segundos depois de responder.
- [ ] Fechar o navegador, entrar de novo e continuar da mesma etapa.
- [ ] Anexar PDF, JPG e PNG; arquivo de outro tipo ou acima de 15 MB é recusado (exige R2).
- [ ] Revisão lista todas as respostas; "Editar" volta à etapa.
- [ ] Enviar: o briefing fica "Recebido" e não aceita mais alterações.
- [ ] Meus dados: editar, baixar cópia (JSON) e pedir exclusão.
- [ ] Com "reduzir movimento" ligado no aparelho, sem animações.

## Administração
- [ ] Painel só abre com e-mail listado em ADMIN_EMAILS; cliente que tenta /admin é recusado.
- [ ] Modo claro e escuro, preferência mantida ao voltar.
- [ ] Briefing recebido mostra complexidade e horas internas; nada disso aparece para o cliente.
- [ ] Mudar status do briefing; copiar briefing consolidado e prompt para IA.
- [ ] Clientes: criar, editar, buscar, exportar (LGPD), mover para lixeira e restaurar em Configurações.
- [ ] Perguntas: criar com condição, opções com pontos, reordenar, desativar; publicar nova versão.
- [ ] Briefing iniciado antes da publicação continua na versão antiga; novo briefing usa a nova.
- [ ] Catálogo: mudar status de um serviço para "aprendizado" o tira da área do cliente.
- [ ] Editar preço e horas de um item; coluna R$/h bruto atualiza.
- [ ] Calculadora: horas 0 ou taxa 100% bloqueiam o resultado com mensagem no campo.
- [ ] Calculadora: modo avaliar com 990, 20 h, 100 de custos, 6% → 41,53/h e alerta abaixo do mínimo.
- [ ] Desconto abaixo da meta gera alerta; parcelas somam o preço final.
- [ ] Salvar cálculo e vê-lo na lista.
- [ ] Configurações: meta por hora inválida é recusada; valores salvos viram padrão da calculadora.
- [ ] Backups: "Baixar cópia" gera arquivo; "Gravar backup agora" lista o arquivo (exige R2).
- [ ] Histórico registra login, criação, edição, exclusão e restauração.

## Segurança e publicação
- [ ] Página não aparece em buscadores (cabeçalho X-Robots-Tag e robots.txt).
- [ ] Sair encerra a sessão; voltar no navegador não reabre o painel.
- [ ] Cliente A não abre o link de briefing do cliente B (mostra "não encontrado").
- [ ] Endereço de teste protegido pelo Cloudflare Access (quando autorizado).
