# Publicação no ambiente de teste (Cloudflare)

Tudo abaixo usa apenas planos gratuitos. Nada vai para produção. Tempo estimado: 30 a 40 minutos.

## O que você precisa
- Conta gratuita na Cloudflare (dash.cloudflare.com).
- Node.js 20 ou mais recente no computador.
- Esta pasta (`v01/jl-plataforma`).

## Passo a passo

1. **Instalar dependências** (na pasta do projeto)
   ```
   npm install
   npx wrangler login
   ```
2. **Criar o banco de teste**
   ```
   npx wrangler d1 create jl-teste
   ```
   Copie o `database_id` exibido e cole no `wrangler.toml` (e no `backup-worker/wrangler.toml`, se for usar o backup diário).
3. **Definir quem é administradora**: no `wrangler.toml`, troque `ADMIN_EMAILS` pelo seu e-mail.
4. **Criar as tabelas e os dados iniciais**
   ```
   npm run db:teste
   ```
5. **Criar o projeto Pages**
   ```
   npx wrangler pages project create jl-plataforma-teste --production-branch main
   ```
6. **Cadastrar os segredos** (cada comando pede o valor)
   ```
   npx wrangler pages secret put SEGREDO_SESSAO --project-name jl-plataforma-teste
   npx wrangler pages secret put CHAVE_ADMIN_TESTE --project-name jl-plataforma-teste
   ```
   - `SEGREDO_SESSAO`: texto aleatório longo. Gere com `openssl rand -base64 48`.
   - `CHAVE_ADMIN_TESTE`: sua chave de acesso ao painel enquanto não houver envio de e-mail (mínimo 20 caracteres; guarde num gerenciador de senhas).
7. **Publicar**
   ```
   npm run deploy:teste
   ```
   O endereço aparece no final (algo como `https://jl-plataforma-teste.pages.dev`).
8. **Primeiro acesso**
   - Painel: `https://…pages.dev/admin/` → seu e-mail → digite a `CHAVE_ADMIN_TESTE`.
   - Área do cliente: `https://…pages.dev/` → qualquer e-mail de teste → o código aparece na tela (só no ambiente de teste).

## Itens que dependem da sua autorização
Funcionam no plano gratuito, mas a Cloudflare pode pedir um cartão cadastrado para ativá-los.

| Recurso | Para quê | Sem ele |
| --- | --- | --- |
| R2 (10 GB grátis) | Anexos dos clientes e backup diário automático | Anexos desativados; backup só manual ("Baixar cópia" em Configurações) |
| Cloudflare Access (até 50 usuários grátis) | Restringir o site de teste a você e testadores | Quem tiver o link vê a tela de entrada (dados continuam protegidos por login) |
| Provedor de e-mail (ex.: Resend, 3.000/mês grátis) | Enviar o código de acesso por e-mail | Código na tela para clientes de teste; chave para a administração |

### Ativar o R2 (após autorização)
```
npx wrangler r2 bucket create jl-teste-arquivos
```
Descomente o bloco `[[r2_buckets]]` no `wrangler.toml` e publique de novo (`npm run deploy:teste`).
Backup diário: `npx wrangler deploy -c backup-worker/wrangler.toml` (todo dia às 03:00 de Brasília, retenção de 30 dias).

### Ativar o Cloudflare Access (após autorização)
Zero Trust → Access → Applications → Add → Self-hosted → domínio `jl-plataforma-teste.pages.dev` → política "Allow" com os e-mails autorizados.
Para exigir o Access também na API do painel, cadastre as variáveis `ACCESS_EQUIPE` e `ACCESS_AUD` (o AUD aparece na aplicação criada).

## Restaurar um backup
Pelo painel (V01.1): Configurações → Backup → Restaurar a partir de arquivo. Alternativa por linha de comando:
```
node tools/restaurar-backup.mjs backup.json > restaurar.sql
npx wrangler d1 execute jl-teste --remote --file restaurar.sql
```
Faça primeiro num banco vazio de teste. O D1 também guarda pontos de restauração automáticos (Time Travel): `npx wrangler d1 time-travel info jl-teste`.

## Atualizar depois de mudanças
O ambiente de teste publica sozinho a cada push na branch `main` do GitHub (Cloudflare Pages ligado ao repositório).
Ordem obrigatória quando houver migração nova:
1. Baixar uma cópia (painel → Configurações → Backup → "Baixar cópia agora").
2. Aplicar a migração no banco de teste (`npm run db:teste`). Migrações só acrescentam colunas e tabelas.
3. Conferir as contagens (clientes, briefings, respostas) antes e depois.
4. Mesclar na `main` (publicação automática em 1 a 2 minutos).

### V01.1
Migrações pendentes no banco de teste: `0003_v011_investimento.sql` e `0004_v011_gestao.sql`. A versão V01 continua funcionando com elas aplicadas.

### Voltar à versão anterior
- Código: Cloudflare → Workers e Pages → jl-plataforma-teste → Implantações → implantação anterior → "Reverter" (ou reverter a mesclagem no GitHub).
- Dados: não é preciso desfazer as migrações. Se algum dado precisar voltar: painel → Configurações → Backup → Restaurar (valida o arquivo, guarda cópia preventiva e confere as contagens). O D1 guarda pontos de restauração por 30 dias (`npx wrangler d1 time-travel info jl-teste`).

## Desenvolvimento local (opcional)
```
npm run db:local
cp .dev.vars.exemplo .dev.vars
npm run dev             # http://localhost:8788
npm test                # regras de negócio
npm run test:api        # API da V01 (com o servidor local rodando)
npm run test:v011       # API da V01.1 (rode separado do anterior: o limite de pedidos de código vale por e-mail)
```
