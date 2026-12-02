// Gera migrations/0002_dados_iniciais.sql. Rodar: node tools/gerar-dados-iniciais.mjs
// Preços: PDF "Referências de preços" (página 1, lançamento). Horas estimadas: ponto de partida editável.
import { writeFileSync } from 'node:fs';

const agora = '2026-12-02T00:00:00.000Z';
const q = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const j = v => v == null ? 'NULL' : q(JSON.stringify(v));
const linhas = [];

const CATEGORIAS = [
  ['sites', 'Sites', 'Presença profissional, de uma a dez páginas.', 'disponivel'],
  ['landing', 'Landing pages', 'Uma página focada em um objetivo.', 'disponivel'],
  ['jogos', 'Jogos', 'Quizzes, jogos de cartas e jogos educativos.', 'disponivel'],
  ['apps', 'Aplicativos', 'Ferramentas simples de controle e cadastro.', 'aprendizado'],
  ['identidade', 'Identidade visual', 'Logomarca, cores, tipografia e manual.', 'disponivel'],
  ['produtos', 'Produtos digitais e impressos', 'E-books, jogos de cartas e materiais gráficos.', 'disponivel'],
  ['redes', 'Redes sociais', 'Artes, pacotes de posts e calendário.', 'disponivel'],
  ['personalizado', 'Projeto personalizado', 'Uma ideia que não cabe nas outras opções.', 'disponivel']
];
CATEGORIAS.forEach(([slug, nome, desc, status], i) => linhas.push(
  `INSERT INTO categorias (id, slug, nome, descricao, status, visivel_cliente, ordem, atualizado_em) VALUES (${q('cat_' + slug)}, ${q(slug)}, ${q(nome)}, ${q(desc)}, ${q(status)}, ${status === 'disponivel' ? 1 : 0}, ${i + 1}, ${q(agora)});`));

const ITENS = [
  ['landing', 'Landing page simples', 590, 990, 12], ['sites', 'Site profissional até 5 páginas', 990, 2290, 20],
  ['sites', 'Site personalizado até 10 páginas', 1490, 3490, 30], ['sites', 'Site com animações e interatividade', 1890, 4990, 38],
  ['jogos', 'Quiz interativo', 390, 890, 8], ['jogos', 'Jogo de cartas digital simples', 690, 1890, 14],
  ['jogos', 'Jogo educativo básico', 990, 2990, 20], ['apps', 'Aplicativo simples de controle', 890, 1890, 18, 'aprendizado'],
  ['produtos', 'Jogo de cartas para impressão', 490, 1590, 10], ['identidade', 'Criação de logomarca', 290, 790, 6],
  ['identidade', 'Identidade visual básica', 590, 1690, 12], ['produtos', 'Diagramação de e-book', 390, 990, 8],
  ['redes', 'Arte para redes sociais (unidade)', 60, null, 1.5], ['redes', 'Pacote de 5 artes', 250, null, 5],
  ['jogos', 'Jogo com fases e desafios', 2990, 5490, 60, 'aprendizado'], ['sites', 'Site com painel administrativo', 3490, 6490, 70, 'futuro'],
  ['sites', 'Loja virtual básica', 2990, 5490, 60, 'futuro'], ['apps', 'Sistema de gestão personalizado', 4990, 9990, 100, 'futuro']
];
ITENS.forEach(([cat, nome, pl, pf, h, st = 'disponivel'], i) => linhas.push(
  `INSERT INTO itens_catalogo (id, categoria_id, nome, status, preco_lancamento, preco_futuro, horas_estimadas, ordem, atualizado_em) VALUES (${q('item_' + String(i + 1).padStart(2, '0'))}, ${q('cat_' + cat)}, ${q(nome)}, ${q(st)}, ${q(pl)}, ${q(pf)}, ${q(h)}, ${i + 1}, ${q(agora)});`));

// [chave, categorias, rótulo, tipo, {opcoes, obrig, cond, imp, horas, ajuda, secao}]
const o = (valor, pontos = 0, horas = 0) => ({ valor, pontos, horas });
const P = [
  ['geral.nome', ['geral'], 'Seu nome', 'texto', { obrig: 1, secao: 'Identificação' }],
  ['geral.empresa', ['geral'], 'Empresa ou projeto', 'texto', { secao: 'Identificação' }],
  ['geral.email', ['geral'], 'E-mail para contato', 'email', { obrig: 1, secao: 'Contato' }],
  ['geral.whatsapp', ['geral'], 'WhatsApp', 'telefone', { secao: 'Contato', ajuda: 'Usaremos este número também se o projeto tiver botão de WhatsApp.' }],
  ['geral.redes', ['geral'], 'Redes sociais atuais', 'texto', { secao: 'Contato', ajuda: 'Links ou @ separados por vírgula.' }],
  ['geral.segmento', ['geral'], 'Segmento de atuação', 'texto', { obrig: 1, secao: 'Negócio' }],
  ['geral.objetivo', ['geral'], 'Qual é o principal objetivo deste projeto?', 'texto_longo', { obrig: 1, secao: 'Negócio' }],
  ['geral.publico', ['geral'], 'Quem é o seu público?', 'texto_longo', { obrig: 1, secao: 'Negócio' }],
  ['geral.diferenciais', ['geral'], 'O que diferencia você dos concorrentes?', 'texto_longo', { secao: 'Negócio' }],
  ['geral.concorrentes', ['geral'], 'Concorrentes ou marcas de referência', 'texto_longo', { secao: 'Negócio' }],
  ['geral.identidade_existente', ['geral'], 'Você já tem identidade visual?', 'escolha', { opcoes: ['Sim, completa', 'Só a logomarca', 'Ainda não'], secao: 'Comunicação' }],
  ['geral.tom', ['geral'], 'Como a marca deve soar?', 'multipla', { opcoes: ['Próxima', 'Profissional', 'Divertida', 'Sofisticada', 'Técnica', 'Inspiradora'], secao: 'Comunicação' }],
  ['geral.materiais', ['geral'], 'Materiais que você já tem', 'multipla', { opcoes: ['Textos', 'Fotos', 'Logomarca', 'Vídeos', 'Nenhum ainda'], secao: 'Comunicação' }],
  ['geral.investimento', ['geral'], 'Investimento previsto', 'escolha', { obrig: 1, opcoes: ['Até R$ 500', 'De R$ 500 a R$ 1.000', 'De R$ 1.000 a R$ 2.000', 'De R$ 2.000 a R$ 5.000', 'Acima de R$ 5.000', 'Prefiro conversar'], secao: 'Prazo e investimento' }],
  ['geral.prazo', ['geral'], 'Prazo desejado', 'escolha', { obrig: 1, opcoes: ['Sem pressa', 'Até 1 mês', 'Até 2 semanas', o('Data específica', 1)], secao: 'Prazo e investimento' }],
  ['geral.prazo_data', ['geral'], 'Qual data?', 'data', { obrig: 1, cond: { chave: 'geral.prazo', op: 'igual', valor: 'Data específica' }, secao: 'Prazo e investimento' }],
  ['geral.expectativas', ['geral'], 'O que você espera ao final do projeto?', 'texto_longo', { secao: 'Prazo e investimento' }],

  ['site.dominio', ['sites', 'landing'], 'Você já tem domínio e hospedagem?', 'escolha', { obrig: 1, opcoes: ['Tenho os dois', 'Tenho só o domínio', o('Preciso contratar', 1, 1), o('Não sei o que é', 1, 1)] }],
  ['landing.acao', ['landing'], 'Qual ação o visitante deve tomar?', 'escolha', { obrig: 1, opcoes: ['Deixar contato', 'Comprar', 'Inscrever-se em evento', 'Chamar no WhatsApp', 'Outra'] }],
  ['site.paginas', ['sites'], 'Quais páginas o site deve ter?', 'multipla', { obrig: 1, opcoes: ['Início', 'Sobre', 'Serviços', 'Portfólio', 'Blog', 'Contato', o('Loja', 4, 20), 'Outras'], imp: 1, horas: 2 }],
  ['site.conteudo', ['sites', 'landing'], 'Os textos estão prontos?', 'escolha', { opcoes: ['Sim', 'Parcialmente', o('Preciso de ajuda', 1, 4)] }],
  ['site.contato', ['sites', 'landing'], 'Formas de contato no site', 'multipla', { opcoes: ['Formulário', 'WhatsApp', 'E-mail', 'Mapa'] }],
  ['site.edicao', ['sites', 'landing'], 'Você quer editar o conteúdo depois, sem ajuda?', 'sim_nao', { imp: 3, horas: 10 }],
  ['site.animacoes', ['sites', 'landing'], 'Quanto movimento você imagina?', 'escala', { opcoes: ['Nenhum', 'Sutil', 'Marcante', 'Interativo'], imp: 1, horas: 3 }],
  ['site.agendamento', ['sites', 'landing'], 'Precisa de agendamento online?', 'sim_nao', { imp: 2, horas: 4 }],
  ['site.agendamento_ferramenta', ['sites', 'landing'], 'Usa alguma ferramenta de agenda hoje?', 'texto', { cond: { chave: 'site.agendamento', op: 'igual', valor: 'sim' } }],
  ['site.estilos', ['sites', 'landing'], 'Quais estilos combinam com você?', 'referencias', { opcoes: ['Minimalista', 'Editorial', 'Orgânico', 'Tecnológico', 'Vibrante', 'Clássico'] }],
  ['site.links_referencia', ['sites', 'landing'], 'Sites que você admira (links)', 'texto_longo', {}],

  ['jogo.finalidade', ['jogos'], 'Qual é a finalidade do jogo?', 'escolha', { obrig: 1, opcoes: ['Educação', 'Treinamento', 'Marketing', 'Entretenimento'] }],
  ['jogo.idade', ['jogos'], 'Público e faixa etária', 'escolha', { obrig: 1, opcoes: ['Até 6 anos', '7 a 12 anos', '13 a 17 anos', 'Adultos', 'Todas as idades'] }],
  ['jogo.metodologia', ['jogos'], 'Há uma metodologia ou conteúdo pedagógico a seguir?', 'texto_longo', {}],
  ['jogo.modo', ['jogos'], 'Modo de jogo', 'escolha', { obrig: 1, opcoes: ['Individual', o('Multiplayer', 5, 30)] }],
  ['jogo.fases', ['jogos'], 'Quantas fases ou níveis?', 'numero', { imp: 0, horas: 2, ajuda: 'Aproximado. Cada fase soma horas à estimativa interna.' }],
  ['jogo.pontuacao', ['jogos'], 'Terá pontuação?', 'sim_nao', { imp: 1, horas: 2 }],
  ['jogo.progresso', ['jogos'], 'Precisa salvar o progresso do jogador?', 'sim_nao', { imp: 2, horas: 6 }],
  ['jogo.offline', ['jogos'], 'Precisa funcionar sem internet?', 'sim_nao', { imp: 2, horas: 6 }],
  ['jogo.comercializacao', ['jogos'], 'Como será distribuído?', 'escolha', { opcoes: ['Uso próprio', 'Gratuito ao público', o('Venda', 2, 6)] }],

  ['app.problema', ['apps'], 'Que problema o aplicativo deve resolver?', 'texto_longo', { obrig: 1 }],
  ['app.processo_atual', ['apps'], 'Como esse processo é feito hoje?', 'texto_longo', {}],
  ['app.funcoes', ['apps'], 'Funções indispensáveis', 'texto_longo', { obrig: 1 }],
  ['app.usuarios', ['apps'], 'Quantas pessoas vão usar?', 'escolha', { obrig: 1, opcoes: ['Só eu', o('Até 5', 1, 4), o('Até 20', 2, 8), o('Mais de 20', 4, 16)] }],
  ['app.permissoes', ['apps'], 'Pessoas diferentes terão permissões diferentes?', 'sim_nao', { imp: 3, horas: 10 }],
  ['app.dados', ['apps'], 'Quais dados serão registrados?', 'texto_longo', {}],
  ['app.relatorios', ['apps'], 'Precisa de relatórios?', 'sim_nao', { imp: 2, horas: 8 }],
  ['app.import_export', ['apps'], 'Importação e exportação', 'multipla', { opcoes: ['Importar planilhas', 'Exportar planilhas', 'Exportar PDF'], imp: 1, horas: 4 }],
  ['app.dados_sensiveis', ['apps'], 'Haverá dados sensíveis (saúde, financeiros, documentos)?', 'sim_nao', { imp: 4, horas: 12 }],
  ['app.offline', ['apps'], 'Precisa funcionar sem internet?', 'sim_nao', { imp: 3, horas: 12 }],
  ['app.integracoes', ['apps'], 'Integrações com outros sistemas', 'texto', { imp: 0 }],

  ['id.nome_marca', ['identidade'], 'Nome da marca', 'texto', { obrig: 1 }],
  ['id.slogan', ['identidade'], 'Slogan (se houver)', 'texto', {}],
  ['id.significado', ['identidade'], 'O que o nome significa ou representa?', 'texto_longo', {}],
  ['id.valores', ['identidade'], 'Valores da marca', 'texto_longo', {}],
  ['id.marca_existente', ['identidade'], 'Criar do zero ou renovar?', 'escolha', { obrig: 1, opcoes: ['Criar do zero', 'Renovar a marca atual'] }],
  ['id.cores', ['identidade'], 'Cores que você gosta ou quer evitar', 'texto', {}],
  ['id.estilos', ['identidade'], 'Estilos de referência', 'referencias', { opcoes: ['Minimalista', 'Editorial', 'Orgânico', 'Tecnológico', 'Vibrante', 'Clássico'] }],
  ['id.aplicacoes', ['identidade'], 'Onde a marca será aplicada?', 'multipla', { opcoes: ['Cartão de visita', 'Redes sociais', 'Site', 'Embalagem', 'Papelaria', 'Fachada'], imp: 1, horas: 1 }],
  ['id.manual', ['identidade'], 'Precisa de manual de identidade?', 'sim_nao', { imp: 2, horas: 6 }],
  ['id.formatos', ['identidade'], 'Formatos de entrega', 'multipla', { opcoes: ['PNG', 'SVG', 'PDF', 'JPG'] }],

  ['prod.formato', ['produtos'], 'Que tipo de produto?', 'escolha', { obrig: 1, opcoes: ['E-book', 'Jogo de cartas', 'Material impresso', 'Material digital', 'Outro'] }],
  ['prod.conteudo', ['produtos'], 'O conteúdo está pronto?', 'escolha', { opcoes: ['Sim', 'Parcialmente', o('Preciso de ajuda', 2, 6)] }],
  ['prod.tamanho', ['produtos'], 'Tamanho ou formato final', 'texto', {}],
  ['prod.paginas', ['produtos'], 'Quantas páginas ou cartas?', 'numero', { horas: 0.25 }],
  ['prod.ilustracoes', ['produtos'], 'Precisa de ilustrações exclusivas?', 'sim_nao', { imp: 3, horas: 10 }],
  ['prod.referencias', ['produtos'], 'Referências', 'texto_longo', {}],
  ['prod.comercializacao', ['produtos'], 'Finalidade', 'escolha', { opcoes: ['Venda', 'Brinde', 'Uso interno'] }],
  ['prod.grafica', ['produtos'], 'Impressão', 'escolha', { opcoes: ['Já tenho gráfica', 'Preciso de indicação', 'Só digital'] }],

  ['redes.canais', ['redes'], 'Quais canais?', 'multipla', { obrig: 1, opcoes: ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'Pinterest'] }],
  ['redes.objetivos', ['redes'], 'Objetivos nas redes', 'texto_longo', {}],
  ['redes.frequencia', ['redes'], 'Frequência de publicação', 'escolha', { opcoes: ['1 vez por semana', o('2 a 3 vezes por semana', 1, 4), o('Diária', 3, 12)] }],
  ['redes.formatos', ['redes'], 'Formatos', 'multipla', { opcoes: ['Post', 'Carrossel', 'Stories', o('Reels', 2, 4)] }],
  ['redes.fotos', ['redes'], 'Fotos', 'escolha', { opcoes: ['Tenho fotos próprias', 'Preciso de banco de imagens'] }],
  ['redes.legendas', ['redes'], 'Precisa de legendas?', 'sim_nao', { imp: 1, horas: 2 }],
  ['redes.animacoes', ['redes'], 'Quer artes animadas?', 'sim_nao', { imp: 2, horas: 4 }],
  ['redes.calendario', ['redes'], 'Precisa de calendário de publicações?', 'sim_nao', { imp: 1, horas: 2 }],

  ['pers.ideia', ['personalizado'], 'Conte a sua ideia', 'texto_longo', { obrig: 1 }],
  ['pers.problema', ['personalizado'], 'Que problema ela resolve?', 'texto_longo', {}],
  ['pers.referencias', ['personalizado'], 'Referências', 'texto_longo', {}],
  ['pers.funcoes', ['personalizado'], 'Funções indispensáveis', 'texto_longo', {}],
  ['pers.resultado', ['personalizado'], 'Resultado esperado', 'texto_longo', {}],

  ['final.anexos', ['final'], 'Anexos e referências', 'anexo', { ajuda: 'PDF, JPG, PNG, WEBP ou DOCX, até 15 MB cada, no máximo 10 arquivos.' }],
  ['final.observacoes', ['final'], 'Algo mais que devemos saber?', 'texto_longo', {}]
];
P.forEach(([chave, cats, rotulo, tipo, x], i) => linhas.push(
  `INSERT INTO perguntas (id, chave, categorias, secao, ordem, rotulo, ajuda, tipo, opcoes, obrigatoria, condicao, visivel_cliente, impacto_complexidade, impacto_horas, ativa, criado_em, atualizado_em) VALUES (${q('perg_' + String(i + 1).padStart(3, '0'))}, ${q(chave)}, ${j(cats)}, ${q(x.secao || null)}, ${(i + 1) * 10}, ${q(rotulo)}, ${q(x.ajuda || null)}, ${q(tipo)}, ${j(x.opcoes || null)}, ${x.obrig || 0}, ${j(x.cond || null)}, 1, ${x.imp || 0}, ${x.horas || 0}, 1, ${q(agora)}, ${q(agora)});`));

const CONF = {
  meta_hora: 50, taxa_tributaria: 6, reserva_imprevistos: 15, rateio_fixo: 0, desconto: 0,
  entrada_percentual: 50, parcelas_saldo: 1, arredondamento: 10,
  complexidade_limites: { media: 6, alta: 14 }, lgpd_versao: '2026-12', anexo_max_mb: 15, anexo_max_arquivos: 10
};
Object.entries(CONF).forEach(([k, v]) => linhas.push(`INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (${q(k)}, ${j(v)}, ${q(agora)});`));

writeFileSync(new URL('../migrations/0002_dados_iniciais.sql', import.meta.url), '-- Gerado por tools/gerar-dados-iniciais.mjs. Dados iniciais editáveis pelo painel.\n' + linhas.join('\n') + '\n');
console.log(linhas.length + ' linhas');
