-- V01.1: briefings criados pela administração, links de acesso, notificações, registro de backups.
-- Só acrescenta colunas e tabelas: nenhum dado existente é apagado ou alterado.

ALTER TABLE clientes ADD COLUMN ficticio INTEGER NOT NULL DEFAULT 0;      -- cliente fictício, só para testes
ALTER TABLE briefings ADD COLUMN origem TEXT NOT NULL DEFAULT 'cliente';  -- 'cliente' | 'admin'
ALTER TABLE briefings ADD COLUMN criado_por TEXT;                         -- usuário que criou

-- Links de acesso de uso único. Guardamos só o hash do token.
-- tipo 'briefing': o cliente abre o briefing sem pedir código (7 dias).
-- tipo 'teste': acesso de teste à área do cliente, só no ambiente de teste e para cliente fictício (30 minutos).
CREATE TABLE links_acesso (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('briefing', 'teste')),
  cliente_id TEXT NOT NULL REFERENCES clientes(id),
  briefing_id TEXT REFERENCES briefings(id),
  hash_token TEXT NOT NULL UNIQUE,
  expira_em TEXT NOT NULL,
  usado_em TEXT,
  criado_por TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_links_cliente ON links_acesso(cliente_id);

-- Notificações do painel. O envio por e-mail fica desligado até a ativação do provedor (ponto 3).
CREATE TABLE notificacoes (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,              -- novo_briefing | exclusao | backup | seguranca | sistema
  titulo TEXT NOT NULL,
  texto TEXT,
  link TEXT,
  lida_em TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_notif_data ON notificacoes(criado_em);

-- Histórico de backups (sucessos e falhas), para o painel mostrar o último backup bem-sucedido.
CREATE TABLE backups_registro (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,              -- download | nuvem | preventivo | restauracao | automatico
  status TEXT NOT NULL CHECK (status IN ('ok', 'falha')),
  detalhe TEXT,
  linhas TEXT,
  usuario_id TEXT,
  criado_em TEXT NOT NULL
);

-- Cópia preventiva feita automaticamente antes de cada restauração (em partes, por causa do limite de tamanho por linha).
CREATE TABLE backups_preventivos (
  id TEXT NOT NULL,
  parte INTEGER NOT NULL,
  conteudo TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  PRIMARY KEY (id, parte)
);

INSERT OR IGNORE INTO configuracoes (chave, valor, atualizado_em) VALUES
  ('notificacoes', '{"novo_briefing":true,"exclusao":true,"backup":true,"seguranca":true}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
