-- V01.1: nova opção na pergunta de investimento. Só acrescenta; não apaga nem altera respostas existentes.
-- Fica como alteração não publicada: vale para novos briefings depois que a administração publicar nova versão.
UPDATE perguntas
SET opcoes = json_insert(opcoes, '$[#]', 'Ainda não sei, preciso de orientação'),
    atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE chave = 'geral.investimento' AND opcoes NOT LIKE '%Ainda não sei, preciso de orientação%';
