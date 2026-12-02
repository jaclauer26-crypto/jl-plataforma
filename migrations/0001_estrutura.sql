-- jacque lauer · Plataforma de Gestão · V01
-- Datas em ISO 8601 (UTC). JSON guardado como TEXT. Exclusão recuperável via excluido_em.

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nome TEXT,
  papel TEXT NOT NULL CHECK (papel IN ('admin', 'cliente')),
  cliente_id TEXT REFERENCES clientes(id),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL,
  ultimo_acesso TEXT
);

CREATE TABLE codigos_login (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  hash TEXT NOT NULL,
  expira_em TEXT NOT NULL,
  tentativas INTEGER NOT NULL DEFAULT 0,
  usado_em TEXT,
  ip TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_codigos_email ON codigos_login(email, criado_em);

CREATE TABLE sessoes (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  hash_token TEXT NOT NULL UNIQUE,
  expira_em TEXT NOT NULL,
  ip TEXT,
  agente TEXT,
  criado_em TEXT NOT NULL
);

CREATE TABLE clientes (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  empresa TEXT,
  documento TEXT,
  email TEXT COLLATE NOCASE,
  telefone TEXT,
  whatsapp TEXT,
  segmento TEXT,
  cidade TEXT,
  observacoes_internas TEXT,
  consentimento_em TEXT,
  consentimento_versao TEXT,
  exclusao_solicitada_em TEXT,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  excluido_em TEXT
);
CREATE INDEX idx_clientes_email ON clientes(email);

-- Grupos de serviço que o cliente escolhe (Sites, Jogos...). Status controla o que aparece.
CREATE TABLE categorias (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  descricao TEXT,
  status TEXT NOT NULL DEFAULT 'disponivel' CHECK (status IN ('disponivel', 'aprendizado', 'futuro')),
  visivel_cliente INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL,
  excluido_em TEXT
);

-- Itens com preço de referência (interno).
CREATE TABLE itens_catalogo (
  id TEXT PRIMARY KEY,
  categoria_id TEXT REFERENCES categorias(id),
  nome TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disponivel' CHECK (status IN ('disponivel', 'aprendizado', 'futuro')),
  preco_lancamento REAL,
  preco_futuro REAL,
  horas_estimadas REAL,
  observacoes TEXT,
  ordem INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL,
  excluido_em TEXT
);

-- Banco editável de perguntas. chave é canônica: a mesma chave nunca aparece duas vezes num briefing.
CREATE TABLE perguntas (
  id TEXT PRIMARY KEY,
  chave TEXT NOT NULL UNIQUE,
  categorias TEXT NOT NULL DEFAULT '["geral"]',
  secao TEXT,
  ordem INTEGER NOT NULL DEFAULT 0,
  rotulo TEXT NOT NULL,
  ajuda TEXT,
  tipo TEXT NOT NULL CHECK (tipo IN ('texto', 'texto_longo', 'email', 'telefone', 'numero', 'data', 'escolha', 'multipla', 'sim_nao', 'escala', 'referencias', 'anexo')),
  opcoes TEXT,
  obrigatoria INTEGER NOT NULL DEFAULT 0,
  condicao TEXT,
  visivel_cliente INTEGER NOT NULL DEFAULT 1,
  impacto_complexidade INTEGER NOT NULL DEFAULT 0,
  impacto_horas REAL NOT NULL DEFAULT 0,
  ativa INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  excluido_em TEXT
);

CREATE TABLE questionario_versoes (
  id TEXT PRIMARY KEY,
  numero INTEGER NOT NULL UNIQUE,
  snapshot TEXT NOT NULL,
  nota TEXT,
  publicada_por TEXT,
  publicada_em TEXT NOT NULL
);

CREATE TABLE briefings (
  id TEXT PRIMARY KEY,
  cliente_id TEXT NOT NULL REFERENCES clientes(id),
  versao_id TEXT NOT NULL REFERENCES questionario_versoes(id),
  categorias TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'enviado', 'em_analise', 'proposta', 'arquivado')),
  etapa_atual INTEGER NOT NULL DEFAULT 0,
  complexidade TEXT,
  pontos_complexidade INTEGER,
  horas_adicionais REAL,
  enviado_em TEXT,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  excluido_em TEXT
);
CREATE INDEX idx_briefings_cliente ON briefings(cliente_id);

CREATE TABLE respostas (
  briefing_id TEXT NOT NULL REFERENCES briefings(id),
  chave TEXT NOT NULL,
  valor TEXT,
  atualizado_em TEXT NOT NULL,
  PRIMARY KEY (briefing_id, chave)
);

CREATE TABLE anexos (
  id TEXT PRIMARY KEY,
  briefing_id TEXT NOT NULL REFERENCES briefings(id),
  cliente_id TEXT NOT NULL REFERENCES clientes(id),
  chave_pergunta TEXT,
  chave_r2 TEXT NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL,
  tamanho INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  excluido_em TEXT
);
CREATE INDEX idx_anexos_briefing ON anexos(briefing_id);

CREATE TABLE calculos (
  id TEXT PRIMARY KEY,
  item_id TEXT REFERENCES itens_catalogo(id),
  briefing_id TEXT REFERENCES briefings(id),
  titulo TEXT,
  entradas TEXT NOT NULL,
  resultado TEXT NOT NULL,
  criado_por TEXT,
  criado_em TEXT NOT NULL,
  excluido_em TEXT
);

CREATE TABLE configuracoes (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE auditoria (
  id TEXT PRIMARY KEY,
  usuario_id TEXT,
  acao TEXT NOT NULL,
  entidade TEXT NOT NULL,
  entidade_id TEXT,
  antes TEXT,
  depois TEXT,
  ip TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_auditoria_data ON auditoria(criado_em);
