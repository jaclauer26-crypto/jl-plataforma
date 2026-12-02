# jacque lauer · Plataforma de Gestão — V01

Atendimento, briefing dinâmico, clientes, editor de questionários, catálogo e preços, calculadora comercial.
Cloudflare Pages + Pages Functions (Hono) + D1 + R2. Sem build: o front-end é HTML, CSS e JavaScript em módulos.

- `public/` — área do cliente (`/`), painel (`/admin/`), estilos, scripts e logomarca original.
- `public/assets/js/nucleo.js` — regras de negócio (calculadora, briefing, pontuação), usadas pelo navegador e pelo servidor.
- `src/server/` — API: autenticação, permissões, rotas do cliente e da administração, anexos, backups.
- `migrations/` — estrutura do banco e dados iniciais (catálogo do PDF, 82 perguntas, configurações).
- `backup-worker/` — backup diário agendado para o R2.
- `tools/` — geração dos dados iniciais e restauração de backup.
- `tests/` — testes de regras e de API.
- `docs/` — publicação no teste, checklist de testes, validação de segurança.

Comece por `docs/PUBLICACAO-TESTE.md`.
