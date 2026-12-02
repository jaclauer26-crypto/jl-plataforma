# Validação de segurança, armazenamento e backups (condição da aprovação)

| Requisito do documento mestre | Como a V01 atende | Verificado por |
| --- | --- | --- |
| Autenticação | Código de uso único por e-mail (10 min, 5 tentativas, limite de pedidos por e-mail e IP). Sessão em cookie HttpOnly, Secure, SameSite=Lax, guardada só como hash. Painel: 12 h; cliente: 7 dias. | Testes de API |
| Permissões no servidor | Toda rota verifica o papel. O papel admin é reconfirmado contra ADMIN_EMAILS a cada requisição. Cloudflare Access opcional como segunda camada no painel. | Testes de API |
| Isolamento entre clientes | Toda consulta do cliente filtra pelo cliente da sessão; arquivos só baixam para o dono ou a administração. | Teste "cliente B não vê A" |
| Dados internos invisíveis ao cliente | A API do cliente usa uma saída própria, sem pontos, horas, complexidade ou preços. | Teste automático |
| LGPD | Aceite registrado com data e versão; exportação dos dados pelo titular e pela administração; pedido de exclusão; política de privacidade (rascunho para revisão jurídica). | Manual |
| Validação de anexos | Tipo verificado pelo conteúdo do arquivo (PDF, JPG, PNG, WEBP, DOCX), extensão compatível, limite de tamanho e quantidade, bucket privado, download com cabeçalhos que impedem execução. | Teste de arquivo disfarçado |
| Credenciais protegidas | Segredos só como secrets do Cloudflare; `.dev.vars` fora do pacote; nenhuma senha no código. | Revisão |
| CSRF e cabeçalhos | Escrita exige cabeçalho próprio e mesma origem; CSP, X-Frame-Options, HSTS, nosniff. | Teste de API |
| Histórico | Tabela de auditoria com usuário, ação, antes e depois. | Teste de API |
| Exclusão recuperável | Lixeira para clientes, briefings, perguntas, itens, serviços e cálculos. | Teste de API |
| Backups restauráveis | Exportação JSON completa; backup diário no R2 com 30 dias de retenção; script de restauração; Time Travel do D1. | Restauração testada em banco separado |
| Ambiente de teste separado | Projeto, banco e bucket próprios (`jl-plataforma-teste`, `jl-teste`); selo "Ambiente de teste" na tela; noindex. Produção será outro projeto. | Configuração |
| Sem armazenamento só local | Dados no D1 (servidor). O navegador guarda apenas a preferência de modo claro/escuro. | Revisão |

## Pendências conhecidas (antes de produção)
- Contratar ou ativar envio de e-mail (sem ele, produção não permite login de clientes).
- Ativar R2 e Access (exigem sua autorização).
- Revisão jurídica da política de privacidade.
- No teste, o código aparece na tela para e-mails de clientes: qualquer pessoa com o link pode criar conta de teste com qualquer e-mail. Por isso: usar só dados fictícios e, de preferência, proteger o endereço com Access.
