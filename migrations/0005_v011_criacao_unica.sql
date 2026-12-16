-- V01.1: proteção contra briefing duplicado. Cada pedido de criação leva uma chave única;
-- o banco recusa uma segunda linha com a mesma chave. Só acrescenta: nada é apagado ou alterado.
ALTER TABLE briefings ADD COLUMN chave_criacao TEXT;
CREATE UNIQUE INDEX idx_briefings_chave_criacao ON briefings(chave_criacao) WHERE chave_criacao IS NOT NULL;
ALTER TABLE clientes ADD COLUMN chave_criacao TEXT;
CREATE UNIQUE INDEX idx_clientes_chave_criacao ON clientes(chave_criacao) WHERE chave_criacao IS NOT NULL;
