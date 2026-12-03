import { $, $$, esc, api, aviso, mostrarErros, confirmar, brl, num, data, dataHora, lerNumero, logo, roteador, telaEntrar, copiar, baixarJson, animarFios, marcarAmbiente } from './ui.js';
marcarAmbiente();
import { calcular, validarCalculo } from './nucleo.js';

const app = $('#app');
let eu = null, catalogoCache = null;
const COMPLEX = { baixa: 'ok', media: 'at', alta: 'al' };
const COMPLEX_TXT = { baixa: 'baixa', media: 'média', alta: 'alta' };
const STATUS = { rascunho: 'Em preenchimento', enviado: 'Novo', em_analise: 'Em análise', proposta: 'Proposta', arquivado: 'Arquivado' };
const STATUS_CAT = { disponivel: 'Disponível', aprendizado: 'Aprendizado', futuro: 'Futuro' };
const TIPOS = { texto: 'Texto curto', texto_longo: 'Texto longo', email: 'E-mail', telefone: 'Telefone', numero: 'Número', data: 'Data', escolha: 'Escolha única', multipla: 'Múltipla escolha', sim_nao: 'Sim ou não', escala: 'Escala', referencias: 'Referências visuais', anexo: 'Anexo' };
const OPS = { igual: 'é igual a', diferente: 'é diferente de', contem: 'contém', preenchido: 'foi respondida', vazio: 'está vazia' };

/* ---------- Moldura do painel ---------- */
const MENU = [['painel', 'Painel'], ['clientes', 'Clientes'], ['briefings', 'Briefings'], ['perguntas', 'Perguntas'], ['catalogo', 'Catálogo e preços'], ['calculadora', 'Calculadora'], ['configuracoes', 'Configurações']];
const FUTURO = [['Propostas', 'V02'], ['Projetos', 'V03'], ['Financeiro', 'V03'], ['Aprendizado', 'V04']];
function modoAtual() { try { return localStorage.getItem('jl-modo') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'); } catch { return 'claro'; } }
function casca(rota, html) {
  const modo = $('.admin')?.dataset.modo || modoAtual();
  app.innerHTML = `
    <div class="admin" data-modo="${modo}">
      <aside class="adm-lado" aria-label="Módulos">
        <a class="adm-marca" href="#/painel" aria-label="Painel">${logo('logo-topo')}</a>
        <nav class="adm-nav">${MENU.map(([r, n]) => `<a href="#/${r}" ${r === rota ? 'aria-current="page"' : ''}>${n}</a>`).join('')}
          ${FUTURO.map(([n, v]) => `<span class="adm-fora" title="Previsto para ${v}">${n} <span class="ver">${v}</span></span>`).join('')}</nav>
        <div class="adm-pe"><button type="button" class="modo" id="modo" aria-pressed="${modo === 'escuro'}">${modo === 'escuro' ? 'Modo claro' : 'Modo escuro'}</button>
        <button type="button" class="lnk-btn" id="sair">Sair</button></div>
      </aside>
      <div class="adm-corpo" id="corpo"><p class="interno" role="note">Área interna · nada desta tela é exibido ao cliente</p>${html}</div>
    </div>`;
  $('#modo').addEventListener('click', () => {
    const a = $('.admin'), novo = a.dataset.modo === 'escuro' ? 'claro' : 'escuro';
    a.dataset.modo = novo; try { localStorage.setItem('jl-modo', novo); } catch {}
    $('#modo').textContent = novo === 'escuro' ? 'Modo claro' : 'Modo escuro'; $('#modo').setAttribute('aria-pressed', String(novo === 'escuro'));
  });
  $('#sair').addEventListener('click', async () => { await api('POST', '/auth/sair', {}); location.hash = '#/entrar'; eu = null; ir(); });
  return $('#corpo');
}
const cab = (sobre, titulo, extra = '') => `<header class="cab cab-adm"><p class="sobre">${sobre}</p><h1 class="display">${titulo}</h1>${extra}</header>`;
async function catalogo(forcar) { if (!catalogoCache || forcar) catalogoCache = await api('GET', '/admin/catalogo'); return catalogoCache; }
const nomeCat = (cats, s) => cats.find(c => c.slug === s)?.nome || (s === 'geral' ? 'Geral' : s === 'final' ? 'Final' : s);

/* ---------- Painel ---------- */
async function painel() {
  const [r, cat] = await Promise.all([api('GET', '/admin/resumo'), catalogo()]);
  const st = Object.fromEntries(r.catalogo.map(x => [x.status, x.n]));
  const hora = new Date().getHours();
  casca('painel', `
    ${cab(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), `${hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'}${eu.nome ? ', ' + esc(eu.nome.split(' ')[0]) : ''}.`)}
    <dl class="kpis">
      <div><dt>Briefings novos</dt><dd>${r.briefings_novos}</dd><span>aguardando análise</span></div>
      <div><dt>Em preenchimento</dt><dd>${r.em_preenchimento}</dd><span>clientes respondendo</span></div>
      <div><dt>Em análise</dt><dd>${r.em_analise}</dd><span>a precificar</span></div>
      <div><dt>Clientes</dt><dd>${r.clientes}</dd><span>${r.exclusoes_pendentes ? `<strong class="txt-al">${r.exclusoes_pendentes} pedido(s) de exclusão</strong>` : 'cadastrados'}</span></div>
    </dl>
    <div class="adm-grade">
      <section class="bloco bloco-largo" aria-labelledby="t-rec"><h2 id="t-rec">Atividade recente</h2>
        ${r.recentes.length ? `<div class="tabela-rolagem"><table class="tab"><thead><tr><th scope="col">Cliente</th><th scope="col">Serviços</th><th scope="col">Status</th><th scope="col">Complexidade</th><th scope="col">Data</th></tr></thead><tbody>
        ${r.recentes.map(b => `<tr><td><a class="lnk" href="#/briefing/${esc(b.id)}">${esc(b.cliente)}</a>${b.empresa ? `<small class="sub">${esc(b.empresa)}</small>` : ''}</td><td>${esc(b.categorias.map(s => nomeCat(cat.categorias, s)).join(', '))}</td>
          <td>${STATUS[b.status]}</td><td>${b.complexidade ? `<span class="pill pill-${COMPLEX[b.complexidade]}">${COMPLEX_TXT[b.complexidade]}</span>` : '—'}</td><td>${dataHora(b.enviado_em || b.atualizado_em)}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="vazio-bloco">Nenhum briefing ainda. Compartilhe o endereço da área do cliente para receber o primeiro.</p>'}
      </section>
      <section class="bloco" aria-labelledby="t-cat"><h2 id="t-cat">Catálogo</h2>
        <ul class="cat-status"><li><strong>${st.disponivel || 0}</strong> disponíveis</li><li><strong>${st.aprendizado || 0}</strong> em aprendizado</li><li><strong>${st.futuro || 0}</strong> futuros</li></ul>
        <a class="lnk" href="#/catalogo">Editar catálogo</a></section>
      <section class="bloco" aria-labelledby="t-at"><h2 id="t-at">Atalhos</h2>
        <ul class="atalhos"><li><a class="lnk" href="#/calculadora">Calcular um preço</a></li><li><a class="lnk" href="#/clientes/novo">Cadastrar cliente</a></li><li><a class="lnk" href="#/perguntas">Editar perguntas</a></li><li><a class="lnk" href="/" target="_blank" rel="noopener">Ver área do cliente</a></li></ul></section>
    </div>`);
}

/* ---------- Clientes ---------- */
async function clientes(id) {
  if (id === 'novo') return formCliente(null);
  if (id) return fichaCliente(id);
  const corpo = casca('clientes', `${cab('Cadastro', 'Clientes', `<div class="acoes"><a class="btn btn-pri" href="#/clientes/novo">Novo cliente</a></div>`)}
    <form class="busca" role="search" id="f-busca"><label class="sr" for="busca">Buscar</label><input id="busca" type="search" placeholder="Buscar por nome, empresa ou e-mail"></form>
    <div id="lista"></div>`);
  const carregar = async () => {
    const rs = await api('GET', `/admin/clientes?busca=${encodeURIComponent($('#busca').value)}`);
    $('#lista', corpo).innerHTML = rs.length ? `<div class="tabela-rolagem"><table class="tab"><thead><tr><th scope="col">Nome</th><th scope="col">Contato</th><th scope="col">Segmento</th><th scope="col">Briefings</th><th scope="col">Atualizado</th></tr></thead><tbody>
      ${rs.map(c => `<tr><td><a class="lnk" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>${c.empresa ? `<small class="sub">${esc(c.empresa)}</small>` : ''}${c.exclusao_solicitada_em ? ' <span class="pill pill-al">pediu exclusão</span>' : ''}</td>
        <td>${esc(c.email || '')}<small class="sub">${esc(c.whatsapp || c.telefone || '')}</small></td><td>${esc(c.segmento || '—')}</td><td>${c.briefings}</td><td>${data(c.atualizado_em)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="vazio-bloco">Nenhum cliente encontrado.</p>';
  };
  let t; $('#busca').addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 300); });
  $('#f-busca').addEventListener('submit', e => { e.preventDefault(); carregar(); });
  carregar();
}
const CAMPOS_CLI = [['nome', 'Nome', 'text'], ['empresa', 'Empresa', 'text'], ['email', 'E-mail', 'email'], ['whatsapp', 'WhatsApp', 'tel'], ['telefone', 'Telefone', 'tel'], ['documento', 'CPF ou CNPJ', 'text'], ['segmento', 'Segmento', 'text'], ['cidade', 'Cidade', 'text']];
async function formCliente(c) {
  const corpo = casca('clientes', `${cab(c ? 'Editar cliente' : 'Novo cliente', c ? esc(c.nome) : 'Cadastrar cliente')}
    <form id="f-cli" class="form-grade" novalidate>
      ${CAMPOS_CLI.map(([k, r, t]) => `<div class="cc" data-campo="${k}"><label for="c-${k}">${r}${k === 'nome' ? ' *' : ''}</label><input id="c-${k}" type="${t}" value="${esc(c?.[k] ?? '')}"></div>`).join('')}
      <div class="cc cc-largo" data-campo="observacoes_internas"><label for="c-observacoes_internas">Observações internas</label><textarea id="c-observacoes_internas" rows="4">${esc(c?.observacoes_internas ?? '')}</textarea></div>
      <div class="acoes cc-largo"><button class="btn btn-pri" type="submit">Salvar</button><a class="btn btn-ter" href="#/clientes${c ? '/' + esc(c.id) : ''}">Cancelar</a></div>
    </form>`);
  const f = $('#f-cli', corpo);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const body = Object.fromEntries([...CAMPOS_CLI.map(x => x[0]), 'observacoes_internas'].map(k => [k, $('#c-' + k).value]));
    try {
      const r = c ? await api('PUT', `/admin/clientes/${c.id}`, body) : await api('POST', '/admin/clientes', body);
      aviso('Cliente salvo.'); location.hash = `#/clientes/${c ? c.id : r.id}`;
    } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
}
async function fichaCliente(id, editar) {
  const [d, cat] = await Promise.all([api('GET', `/admin/clientes/${id}`), catalogo()]);
  const c = d.cliente;
  if (editar) return formCliente(c);
  const corpo = casca('clientes', `${cab('Cliente', esc(c.nome), `<div class="acoes"><button class="btn btn-pri" id="editar">Editar</button><button class="btn btn-ter" id="exportar">Exportar dados (LGPD)</button><button class="btn btn-ter" id="excluir">Mover para lixeira</button></div>`)}
    ${c.excluido_em ? '<p class="alerta">Este cliente está na lixeira.</p>' : ''}
    ${c.exclusao_solicitada_em ? `<p class="alerta">Pediu exclusão dos dados em ${data(c.exclusao_solicitada_em)}. Exporte, confirme obrigações legais e exclua.</p>` : ''}
    <div class="adm-grade">
      <section class="bloco"><h2>Contato</h2><dl class="ficha">
        ${CAMPOS_CLI.slice(1).map(([k, r]) => `<div><dt>${r}</dt><dd>${esc(c[k] || '—')}</dd></div>`).join('')}
        <div><dt>Consentimento LGPD</dt><dd>${c.consentimento_em ? `${data(c.consentimento_em)} (versão ${esc(c.consentimento_versao)})` : 'Cadastrado pela administração'}</dd></div></dl></section>
      <section class="bloco"><h2>Observações internas</h2><p class="pre">${esc(c.observacoes_internas || '—')}</p></section>
      <section class="bloco"><h2>Histórico</h2><ul class="hist">${d.historico.map(h => `<li><span>${esc(h.acao)} · ${esc(h.entidade)}</span><small>${dataHora(h.criado_em)}</small></li>`).join('') || '<li>Sem registros.</li>'}</ul></section>
      <section class="bloco bloco-largo"><h2>Briefings</h2>${d.briefings.length ? `<ul class="lista-proj">${d.briefings.map(b => `<li><a href="#/briefing/${esc(b.id)}"><span class="proj-nome">${esc(b.categorias.map(s => nomeCat(cat.categorias, s)).join(' + '))}</span><span class="proj-meta">${b.enviado_em ? 'Enviado ' + data(b.enviado_em) : 'Criado ' + data(b.criado_em)}</span><span class="pill">${STATUS[b.status]}</span><span class="proj-acao">Abrir</span></a></li>`).join('')}</ul>` : '<p class="vazio-bloco">Nenhum briefing.</p>'}</section>
    </div>`);
  $('#editar', corpo).addEventListener('click', () => formCliente(c));
  $('#exportar', corpo).addEventListener('click', async () => baixarJson(`cliente-${c.id}.json`, await api('GET', `/admin/clientes/${c.id}/exportar`)));
  $('#excluir', corpo).addEventListener('click', async () => {
    if (!(await confirmar(`Mover ${c.nome} para a lixeira? O acesso do cliente fica bloqueado. É possível restaurar em Configurações.`, 'Mover'))) return;
    await api('DELETE', `/admin/clientes/${c.id}`); aviso('Cliente movido para a lixeira.'); location.hash = '#/clientes';
  });
}

/* ---------- Briefings ---------- */
async function briefings() {
  const st = new URLSearchParams(location.hash.split('?')[1] || '').get('status') || '';
  const [rs, cat] = await Promise.all([api('GET', `/admin/briefings${st ? '?status=' + st : ''}`), catalogo()]);
  casca('briefings', `${cab('Atendimento', 'Briefings')}
    <nav class="filtros" aria-label="Filtrar por status"><a href="#/briefings" ${!st ? 'aria-current="true"' : ''}>Todos</a>${Object.entries(STATUS).map(([k, n]) => `<a href="#/briefings?status=${k}" ${st === k ? 'aria-current="true"' : ''}>${n}</a>`).join('')}</nav>
    ${rs.length ? `<div class="tabela-rolagem"><table class="tab"><thead><tr><th scope="col">Cliente</th><th scope="col">Serviços</th><th scope="col">Status</th><th scope="col">Complexidade</th><th scope="col">Horas extras</th><th scope="col">Data</th></tr></thead><tbody>
    ${rs.map(b => `<tr><td><a class="lnk" href="#/briefing/${esc(b.id)}">${esc(b.cliente)}</a>${b.empresa ? `<small class="sub">${esc(b.empresa)}</small>` : ''}</td><td>${esc(b.categorias.map(s => nomeCat(cat.categorias, s)).join(', '))}</td><td>${STATUS[b.status]}</td>
      <td>${b.complexidade ? `<span class="pill pill-${COMPLEX[b.complexidade]}">${COMPLEX_TXT[b.complexidade]}</span>` : '—'}</td><td>${b.horas_adicionais != null ? num(b.horas_adicionais, 1) + ' h' : '—'}</td><td>${dataHora(b.enviado_em || b.atualizado_em)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="vazio-bloco">Nenhum briefing neste filtro.</p>'}`);
}
async function briefing(id) {
  const [d, cat] = await Promise.all([api('GET', `/admin/briefings/${id}`), catalogo()]);
  const b = d.briefing;
  const fmt = (p) => {
    const v = p.valor;
    if (p.tipo === 'anexo') { const a = d.anexos.filter(x => x.chave_pergunta === p.chave); return a.length ? a.map(x => `<a class="lnk" href="/api/arquivos/${esc(x.id)}">${esc(x.nome)}</a>`).join(', ') : '—'; }
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '<span class="vazio">—</span>';
    if (Array.isArray(v)) return esc(v.join(', '));
    if (v === 'sim') return 'Sim'; if (v === 'nao') return 'Não';
    return esc(v);
  };
  const corpo = casca('briefings', `${cab(`Briefing · versão ${b.versao} do questionário`, esc(b.cliente))}
    <div class="brief-topo">
      <dl class="ficha ficha-linha">
        <div><dt>Serviços</dt><dd>${esc(b.categorias.map(s => nomeCat(cat.categorias, s)).join(', '))}</dd></div>
        <div><dt>Enviado</dt><dd>${dataHora(b.enviado_em)}</dd></div>
        <div><dt>Complexidade (interna)</dt><dd><span class="pill pill-${COMPLEX[d.estimativa.complexidade]}">${COMPLEX_TXT[d.estimativa.complexidade]}</span> ${d.estimativa.pontos} pontos</dd></div>
        <div><dt>Horas adicionais estimadas</dt><dd>${num(d.estimativa.horas, 1)} h</dd></div>
      </dl>
      <div class="acoes">
        <label class="sel-status"><span class="sr">Status</span><select id="status">${Object.entries(STATUS).map(([k, n]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <a class="btn btn-pri" href="#/calculadora/briefing/${esc(b.id)}">Precificar</a>
        <button class="btn btn-ter" id="consolidado">Copiar briefing consolidado</button>
        <button class="btn btn-ter" id="prompt">Copiar prompt para IA</button>
      </div>
      <p class="nota">A classificação é só uma referência interna e nunca aprova nada automaticamente.</p>
    </div>
    ${d.etapas.map(e => `<section class="rev-bloco"><div class="rev-cab"><h2>${esc(e.nome)}</h2></div><dl class="rev-lista">${e.perguntas.map(p => `<div><dt>${esc(p.rotulo)}</dt><dd>${fmt(p)}</dd></div>`).join('')}</dl></section>`).join('')}
    <div class="acoes"><button class="btn btn-ter" id="excluir">Mover para lixeira</button></div>`);
  $('#status', corpo).addEventListener('change', async e => { try { await api('PUT', `/admin/briefings/${id}/status`, { status: e.target.value }); aviso('Status atualizado.'); } catch (er) { aviso(er.message, 'erro'); } });
  $('#consolidado', corpo).addEventListener('click', async () => copiar((await api('GET', `/admin/briefings/${id}/consolidado`)).markdown));
  $('#prompt', corpo).addEventListener('click', async () => {
    const m = (await api('GET', `/admin/briefings/${id}/consolidado`)).markdown;
    copiar(`Você é um especialista em projetos digitais e criação visual. Com base no briefing abaixo, escreva uma especificação técnica objetiva: escopo, páginas ou telas, funcionalidades, conteúdo necessário, riscos, perguntas em aberto e uma divisão em etapas. Não invente informações que não estejam no briefing.\n\n${m}`);
  });
  $('#excluir', corpo).addEventListener('click', async () => { if (await confirmar('Mover este briefing para a lixeira?', 'Mover')) { await api('DELETE', `/admin/briefings/${id}`); location.hash = '#/briefings'; } });
}

/* ---------- Editor de perguntas ---------- */
async function perguntas(acao, pid) {
  const [d, cat] = await Promise.all([api('GET', '/admin/perguntas'), catalogo()]);
  if (acao === 'nova') return formPergunta(null, d.perguntas, cat);
  if (acao === 'editar') return formPergunta(d.perguntas.find(p => p.id === pid), d.perguntas, cat);
  const filtro = new URLSearchParams(location.hash.split('?')[1] || '').get('cat') || 'geral';
  const grupos = ['geral', ...cat.categorias.map(c => c.slug), 'final'];
  const lista = d.perguntas.filter(p => p.categorias.includes(filtro));
  const corpo = casca('perguntas', `${cab('Questionário', 'Editor de perguntas', `<div class="acoes"><a class="btn btn-pri" href="#/perguntas/nova">Nova pergunta</a><button class="btn ${d.pendente ? 'btn-sec' : 'btn-ter'}" id="publicar">Publicar versão ${d.versoes.length ? d.versoes[0].numero + 1 : 1}</button></div>`)}
    <p class="nota">${d.pendente ? '<strong>Há alterações não publicadas.</strong> Novos briefings usam a última versão publicada; briefings em andamento continuam na versão em que começaram.' : `Versão ${d.versoes[0]?.numero} publicada em ${dataHora(d.versoes[0]?.publicada_em)}. Nenhuma alteração pendente.`}</p>
    <nav class="filtros" aria-label="Categoria">${grupos.map(g => `<a href="#/perguntas?cat=${g}" ${g === filtro ? 'aria-current="true"' : ''}>${esc(nomeCat(cat.categorias, g))} <small>${d.perguntas.filter(p => p.categorias.includes(g)).length}</small></a>`).join('')}</nav>
    <ol class="perg-lista" id="plista">${lista.map((p, i) => `
      <li class="${p.ativa ? '' : 'inativa'}" data-id="${esc(p.id)}">
        <div class="perg-txt"><a class="lnk" href="#/perguntas/editar/${esc(p.id)}">${esc(p.rotulo)}</a>
          <small class="sub"><code>${esc(p.chave)}</code> · ${TIPOS[p.tipo]}${p.obrigatoria ? ' · obrigatória' : ''}${p.condicao ? ' · condicional' : ''}${p.categorias.length > 1 ? ' · compartilhada: ' + esc(p.categorias.map(s => nomeCat(cat.categorias, s)).join(', ')) : ''}${p.ativa ? '' : ' · inativa'}${p.visivel_cliente ? '' : ' · só interna'}${p.impacto_complexidade || p.impacto_horas ? ` · impacto ${p.impacto_complexidade} pt / ${p.impacto_horas} h` : ''}</small></div>
        <div class="perg-ord"><button type="button" class="ico" data-mover="-1" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="ico" data-mover="1" aria-label="Descer" ${i === lista.length - 1 ? 'disabled' : ''}>↓</button></div>
      </li>`).join('')}</ol>
    <details class="versoes"><summary>Versões publicadas</summary><ul>${d.versoes.map(v => `<li>Versão ${v.numero} · ${dataHora(v.publicada_em)}${v.nota ? ' · ' + esc(v.nota) : ''}</li>`).join('') || '<li>Nenhuma ainda.</li>'}</ul></details>`);
  $$('[data-mover]', corpo).forEach(b => b.addEventListener('click', async () => {
    const li = b.closest('li'), dir = Number(b.dataset.mover);
    const ids = lista.map(p => p.id), i = ids.indexOf(li.dataset.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    // Reordena a categoria inteira mantendo as demais perguntas na posição relativa.
    const todas = d.perguntas.map(p => p.id), pos = todas.filter(x => ids.includes(x)).map(x => todas.indexOf(x)).sort((a, b) => a - b);
    pos.forEach((p, k) => { todas[p] = ids[k]; });
    try { await api('PUT', '/admin/perguntas-ordem', { ids: todas }); perguntas(); } catch (er) { aviso(er.message, 'erro'); }
  }));
  $('#publicar', corpo).addEventListener('click', async () => {
    if (!(await confirmar('Publicar uma nova versão? Novos briefings passam a usar as perguntas atuais.', 'Publicar'))) return;
    try { const v = await api('POST', '/admin/questionario/publicar', { nota: '' }); aviso(`Versão ${v.numero} publicada.`); perguntas(); } catch (er) { aviso(er.message, 'erro'); }
  });
}
function opcoesParaTexto(ops) { return (ops || []).map(o => (typeof o === 'string' ? o : [o.valor, o.pontos || 0, o.horas || 0].join(' | '))).join('\n'); }
function textoParaOpcoes(t) {
  return t.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const [valor, pontos, horas] = l.split('|').map(s => s.trim());
    return pontos || horas ? { valor, pontos: lerNumero(pontos) || 0, horas: lerNumero(horas) || 0 } : valor;
  });
}
function formPergunta(p, todas, cat) {
  const grupos = [['geral', 'Geral'], ...cat.categorias.map(c => [c.slug, c.nome]), ['final', 'Final (anexos e observações)']];
  const corpo = casca('perguntas', `${cab(p ? 'Editar pergunta' : 'Nova pergunta', p ? esc(p.rotulo) : 'Nova pergunta')}
    <form id="f-perg" class="form-grade" novalidate>
      <div class="cc cc-largo" data-campo="rotulo"><label for="p-rotulo">Pergunta *</label><input id="p-rotulo" value="${esc(p?.rotulo ?? '')}" maxlength="300"></div>
      <div class="cc" data-campo="chave"><label for="p-chave">Chave única *</label><input id="p-chave" value="${esc(p?.chave ?? '')}" placeholder="sites.exemplo" ${p ? '' : ''}><p class="ajuda">Use a mesma chave para não repetir a pergunta entre serviços.</p></div>
      <div class="cc" data-campo="tipo"><label for="p-tipo">Tipo de resposta</label><select id="p-tipo">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}" ${p?.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <fieldset class="cc cc-largo" data-campo="categorias"><legend>Aparece em *</legend><div class="chips">${grupos.map(([s, n]) => `<label class="chip"><input type="checkbox" name="cats" value="${s}" ${p?.categorias.includes(s) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div></fieldset>
      <div class="cc" data-campo="secao"><label for="p-secao">Seção (opcional)</label><input id="p-secao" value="${esc(p?.secao ?? '')}"></div>
      <div class="cc" data-campo="ordem"><label for="p-ordem">Ordem</label><input id="p-ordem" inputmode="numeric" value="${p?.ordem ?? (Math.max(0, ...todas.map(x => x.ordem)) + 10)}"></div>
      <div class="cc cc-largo" data-campo="ajuda"><label for="p-ajuda">Explicação para o cliente (opcional)</label><input id="p-ajuda" value="${esc(p?.ajuda ?? '')}" maxlength="500"><p class="ajuda">Aparece em letra menor, logo abaixo da pergunta, para orientar o cliente.</p></div>
      <div class="cc cc-largo" data-campo="opcoes" id="box-opcoes"><label for="p-opcoes">Opções (uma por linha)</label><textarea id="p-opcoes" rows="5">${esc(opcoesParaTexto(p?.opcoes))}</textarea>
        <p class="ajuda">Para dar peso interno a uma opção: <code>Opção | pontos | horas</code>. O cliente vê só o texto.</p></div>
      <fieldset class="cc cc-largo" data-campo="condicao"><legend>Mostrar somente se</legend><div class="cond-linha">
        <select id="p-cchave" aria-label="Pergunta"><option value="">Sempre mostrar</option>${todas.filter(x => x.id !== p?.id).map(x => `<option value="${esc(x.chave)}" ${p?.condicao?.chave === x.chave ? 'selected' : ''}>${esc(x.rotulo)}</option>`).join('')}</select>
        <select id="p-cop" aria-label="Condição">${Object.entries(OPS).map(([k, n]) => `<option value="${k}" ${p?.condicao?.op === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input id="p-cvalor" aria-label="Valor" placeholder="valor (ex.: sim)" value="${esc(p?.condicao?.valor ?? '')}"></div></fieldset>
      <fieldset class="cc cc-largo"><legend>Regras</legend><div class="chips">
        <label class="chip"><input type="checkbox" id="p-obrig" ${p?.obrigatoria ? 'checked' : ''}><span>Obrigatória</span></label>
        <label class="chip"><input type="checkbox" id="p-vis" ${p ? (p.visivel_cliente ? 'checked' : '') : 'checked'}><span>Visível ao cliente</span></label>
        <label class="chip"><input type="checkbox" id="p-ativa" ${p ? (p.ativa ? 'checked' : '') : 'checked'}><span>Ativa</span></label></div></fieldset>
      <div class="cc" data-campo="impacto_complexidade"><label for="p-imp">Impacto na complexidade (pontos)</label><input id="p-imp" inputmode="numeric" value="${p?.impacto_complexidade ?? 0}"></div>
      <div class="cc" data-campo="impacto_horas"><label for="p-horas">Impacto em horas</label><input id="p-horas" inputmode="decimal" value="${String(p?.impacto_horas ?? 0).replace('.', ',')}"></div>
      <p class="nota cc-largo">Impacto: pontos × valor da escala, × 1 quando "sim", × número de itens marcados, ou × 1 quando respondida. Interno, nunca exibido ao cliente.</p>
      <div class="acoes cc-largo"><button class="btn btn-pri" type="submit">Salvar</button><a class="btn btn-ter" href="#/perguntas">Cancelar</a>${p ? '<button type="button" class="btn btn-ter" id="excluir">Mover para lixeira</button>' : ''}</div>
    </form>`);
  const f = $('#f-perg', corpo);
  const comOpcoes = () => { $('#box-opcoes').hidden = !['escolha', 'multipla', 'escala', 'referencias'].includes($('#p-tipo').value); };
  $('#p-tipo').addEventListener('change', comOpcoes); comOpcoes();
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const body = {
      rotulo: $('#p-rotulo').value, chave: $('#p-chave').value.trim(), tipo: $('#p-tipo').value, categorias: $$('input[name=cats]:checked', f).map(i => i.value),
      secao: $('#p-secao').value, ordem: lerNumero($('#p-ordem').value) || 0, ajuda: $('#p-ajuda').value, opcoes: textoParaOpcoes($('#p-opcoes').value),
      condicao: $('#p-cchave').value ? { chave: $('#p-cchave').value, op: $('#p-cop').value, valor: $('#p-cvalor').value } : null,
      obrigatoria: $('#p-obrig').checked, visivel_cliente: $('#p-vis').checked, ativa: $('#p-ativa').checked,
      impacto_complexidade: lerNumero($('#p-imp').value) || 0, impacto_horas: lerNumero($('#p-horas').value) || 0
    };
    try {
      const r = p ? await api('PUT', `/admin/perguntas/${p.id}`, body) : await api('POST', '/admin/perguntas', body);
      // Só confirma depois que o servidor devolve a pergunta relida do banco com o mesmo conteúdo.
      const g = r?.pergunta;
      if (!g || (g.ajuda ?? '') !== body.ajuda.trim() || g.rotulo !== body.rotulo.trim()) throw new Error('Não foi possível confirmar a gravação. Nada foi alterado; tente de novo.');
      aviso('Pergunta salva. Publique uma nova versão para valer nos próximos briefings.'); location.hash = `#/perguntas?cat=${body.categorias[0]}`;
    }
    catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  $('#excluir', corpo)?.addEventListener('click', async () => { if (await confirmar('Mover a pergunta para a lixeira? Briefings já iniciados não mudam.', 'Mover')) { await api('DELETE', `/admin/perguntas/${p.id}`); location.hash = '#/perguntas'; } });
}

/* ---------- Catálogo e preços ---------- */
async function catalogoTela() {
  const d = await catalogo(true);
  const selSt = (v, id) => `<select id="${id}" aria-label="Status">${Object.entries(STATUS_CAT).map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const inp = (v, id, rot, modo = 'decimal') => `<input id="${id}" aria-label="${rot}" inputmode="${modo}" value="${v == null ? '' : String(v).replace('.', ',')}">`;
  const corpo = casca('catalogo', `${cab('Catálogo', 'Serviços e preços', '<div class="acoes"><button class="btn btn-pri" id="novo-item">Novo item</button></div>')}
    <p class="nota">Preços são referências internas editáveis (base: tabela de lançamento). Só serviços disponíveis e visíveis aparecem para o cliente.</p>
    <section class="bloco"><h2>Serviços oferecidos ao cliente</h2><div class="tabela-rolagem"><table class="tab tab-edit"><thead><tr><th scope="col">Serviço</th><th scope="col">Descrição</th><th scope="col">Status</th><th scope="col">Visível</th><th scope="col"><span class="sr">Salvar</span></th></tr></thead><tbody>
    ${d.categorias.map(c => `<tr data-cat="${esc(c.id)}"><td><input id="cn-${esc(c.id)}" aria-label="Nome" value="${esc(c.nome)}"></td><td><input id="cd-${esc(c.id)}" aria-label="Descrição" value="${esc(c.descricao || '')}"></td><td>${selSt(c.status, 'cs-' + c.id)}</td>
      <td><input type="checkbox" id="cv-${esc(c.id)}" aria-label="Visível ao cliente" ${c.visivel_cliente ? 'checked' : ''}></td><td><button class="btn btn-ter btn-p" data-salvar-cat="${esc(c.id)}">Salvar</button></td></tr>`).join('')}
    </tbody></table></div></section>
    <section class="bloco"><h2>Itens e preços de referência</h2><div class="tabela-rolagem"><table class="tab tab-edit"><thead><tr><th scope="col">Item</th><th scope="col">Serviço</th><th scope="col">Status</th><th scope="col">Lançamento (R$)</th><th scope="col">Futuro (R$)</th><th scope="col">Horas</th><th scope="col">R$/h bruto</th><th scope="col"><span class="sr">Ações</span></th></tr></thead><tbody id="itens">
    ${d.itens.map(i => linhaItem(i, d.categorias, selSt, inp)).join('')}
    </tbody></table></div></section>`);
  const lerItem = id => ({ nome: $(`#in-${id}`).value, categoria_id: $(`#ic-${id}`).value, status: $(`#is-${id}`).value, preco_lancamento: numOuVazio($(`#ipl-${id}`).value),
    preco_futuro: numOuVazio($(`#ipf-${id}`).value), horas_estimadas: numOuVazio($(`#ih-${id}`).value), ordem: d.itens.find(x => x.id === id)?.ordem ?? 999 });
  corpo.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.salvarCat) { const id = b.dataset.salvarCat; await api('PUT', `/admin/categorias/${id}`, { nome: $(`#cn-${id}`).value, descricao: $(`#cd-${id}`).value, status: $(`#cs-${id}`).value, visivel_cliente: $(`#cv-${id}`).checked, ordem: d.categorias.find(c => c.id === id).ordem }); aviso('Serviço salvo.'); catalogoTela(); }
      if (b.dataset.salvarItem) { await api('PUT', `/admin/itens/${b.dataset.salvarItem}`, lerItem(b.dataset.salvarItem)); aviso('Item salvo.'); catalogoTela(); }
      if (b.dataset.excluirItem && await confirmar('Mover o item para a lixeira?', 'Mover')) { await api('DELETE', `/admin/itens_catalogo/${b.dataset.excluirItem}`); catalogoTela(); }
      if (b.id === 'novo-item') { await api('POST', '/admin/itens', { nome: 'Novo item', status: 'futuro', categoria_id: d.categorias[0]?.id, ordem: 999 }); aviso('Item criado no fim da lista.'); catalogoTela(); }
    } catch (er) { aviso(er.message, 'erro'); }
  });
}
const numOuVazio = v => (String(v).trim() === '' ? null : lerNumero(v));
function linhaItem(i, cats, selSt, inp) {
  const bruto = i.preco_lancamento && i.horas_estimadas ? brl(i.preco_lancamento / i.horas_estimadas) : '—';
  return `<tr><td><input id="in-${esc(i.id)}" aria-label="Nome" value="${esc(i.nome)}"></td>
    <td><select id="ic-${esc(i.id)}" aria-label="Serviço">${cats.map(c => `<option value="${esc(c.id)}" ${c.id === i.categoria_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></td>
    <td>${selSt(i.status, 'is-' + i.id)}</td><td>${inp(i.preco_lancamento, 'ipl-' + i.id, 'Preço de lançamento')}</td><td>${inp(i.preco_futuro, 'ipf-' + i.id, 'Preço futuro')}</td><td>${inp(i.horas_estimadas, 'ih-' + i.id, 'Horas')}</td>
    <td class="num">${bruto}</td><td class="acoes-linha"><button class="btn btn-ter btn-p" data-salvar-item="${esc(i.id)}">Salvar</button><a class="btn btn-ter btn-p" href="#/calculadora/item/${esc(i.id)}">Calcular</a><button class="ico" data-excluir-item="${esc(i.id)}" aria-label="Mover ${esc(i.nome)} para a lixeira">×</button></td></tr>`;
}

/* ---------- Calculadora ---------- */
async function calculadora(origem, oid) {
  const [cf, cat, hist] = await Promise.all([api('GET', '/admin/configuracoes'), catalogo(), api('GET', '/admin/calculos')]);
  const itens = cat.itens;
  let item = origem === 'item' ? itens.find(i => i.id === oid) : null;
  let ctxBriefing = null;
  if (origem === 'briefing') { const d = await api('GET', `/admin/briefings/${oid}`); ctxBriefing = d; }
  const horasIni = (item?.horas_estimadas || 20) + (ctxBriefing?.estimativa.horas || 0);
  const s = { modo: 'cobrar', item: item?.id || '', horas: horasIni, meta: cf.meta_hora, diretos: 0, rateio: cf.rateio_fixo, taxa: cf.taxa_tributaria, imprev: cf.reserva_imprevistos, desc: cf.desconto, proposto: '', entrada: cf.entrada_percentual, parcelas: cf.parcelas_saldo, arred: cf.arredondamento };
  const c = (id, rot, suf, extra = '') => `<div class="cc" data-campo="${id}"><label for="c-${id}">${rot}</label><div class="cc-in"><input id="c-${id}" inputmode="decimal" value="${String(s[id]).replace('.', ',')}" ${extra}>${suf ? `<span class="suf">${suf}</span>` : ''}</div></div>`;
  const corpo = casca('calculadora', `${cab('Calculadora comercial', 'Quanto cobrar?', `
    <div class="modos" role="radiogroup" aria-label="Modo"><label><input type="radio" name="modo" value="cobrar" checked><span>Quanto cobrar</span></label><label><input type="radio" name="modo" value="avaliar"><span>Avaliar proposta</span></label></div>`)}
    ${ctxBriefing ? `<p class="nota">Briefing de <a class="lnk" href="#/briefing/${esc(oid)}">${esc(ctxBriefing.briefing.cliente)}</a>: complexidade ${COMPLEX_TXT[ctxBriefing.estimativa.complexidade]}, ${num(ctxBriefing.estimativa.horas, 1)} h adicionais somadas às horas do item.</p>` : ''}
    <div class="calc">
      <form class="calc-form" id="calc" novalidate>
        <div class="cc cc-largo"><label for="c-item">Item do catálogo</label><select id="c-item"><option value="">Sem item (avulso)</option>${itens.map(i => `<option value="${esc(i.id)}" ${i.id === s.item ? 'selected' : ''}>${esc(i.nome)}</option>`).join('')}</select><p class="ajuda" id="ref-cat"></p></div>
        <fieldset class="cgrupo"><legend>Trabalho</legend>${c('horas', 'Horas previstas', 'h')}${c('meta', 'Meta por hora', 'R$/h')}</fieldset>
        <fieldset class="cgrupo"><legend>Custos e reservas</legend>${c('diretos', 'Custos diretos', 'R$')}${c('rateio', 'Rateio de custos fixos', 'R$')}${c('taxa', 'Reserva tributária', '%')}${c('imprev', 'Reserva de imprevistos', '%')}</fieldset>
        <fieldset class="cgrupo"><legend>Negociação</legend>${c('proposto', 'Preço proposto', 'R$', 'placeholder="opcional"')}${c('desc', 'Desconto', '%')}${c('entrada', 'Entrada', '%')}${c('parcelas', 'Parcelas do saldo', 'x', 'inputmode="numeric"')}${c('arred', 'Arredondar para', 'R$')}</fieldset>
      </form>
      <section class="calc-res" aria-labelledby="t-res" aria-live="polite"><h2 id="t-res" class="sr">Resultado</h2><div id="res"></div>
        <ul class="avisos"><li>Reserva de imprevistos não é lucro.</li><li>Impostos provisórios: validar a alíquota com o contador.</li><li>Nada desta tela é exibido ao cliente. Propostas só seguem após aprovação (V02).</li></ul>
        <div class="cc"><label for="c-titulo">Nome do cálculo</label><input id="c-titulo" value="${esc(ctxBriefing ? 'Briefing ' + ctxBriefing.briefing.cliente : item ? item.nome : '')}"></div>
        <button type="button" class="btn btn-pri" id="salvar">Salvar cálculo</button></section>
    </div>
    <section class="bloco"><h2>Cálculos salvos</h2>${hist.length ? `<div class="tabela-rolagem"><table class="tab"><thead><tr><th scope="col">Nome</th><th scope="col">Final</th><th scope="col">R$/h</th><th scope="col">Viabilidade</th><th scope="col">Data</th></tr></thead><tbody>
      ${hist.map(h => `<tr><td>${esc(h.titulo || h.item || 'Cálculo')}</td><td class="num">${brl(h.resultado.final)}</td><td class="num">${brl(h.resultado.porHora)}</td><td><span class="pill pill-${{ viavel: 'ok', atencao: 'at', inviavel: 'al' }[h.resultado.viabilidade]}">${{ viavel: 'Viável', atencao: 'Atenção', inviavel: 'Inviável' }[h.resultado.viabilidade]}</span></td><td>${dataHora(h.criado_em)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio-bloco">Nenhum cálculo salvo.</p>'}</section>`);
  const f = $('#calc', corpo);
  const ler = () => {
    const g = k => lerNumero($('#c-' + k).value);
    const p = $('#c-proposto').value.trim();
    return { modo: $('input[name=modo]:checked').value, horas: g('horas'), meta: g('meta'), diretos: g('diretos'), rateio: g('rateio'), taxa: g('taxa'), imprev: g('imprev'), desc: g('desc'), entrada: g('entrada'), parcelas: g('parcelas'), arred: g('arred'), proposto: p === '' ? null : lerNumero(p) };
  };
  const linha = (r, v, cls = '', n = '') => `<div class="rl ${cls}"><dt>${r}${n ? `<small>${n}</small>` : ''}</dt><dd>${v}</dd></div>`;
  const render = () => {
    const e = ler(), er = validarCalculo(e);
    const it = itens.find(i => i.id === $('#c-item').value);
    $('#ref-cat').textContent = it ? `Referência: ${it.preco_lancamento != null ? brl(it.preco_lancamento) : 'sem preço'} · ${it.horas_estimadas ?? '—'} h estimadas · ${STATUS_CAT[it.status]}` : 'Cálculo avulso.';
    mostrarErros(f, er, false);
    corpo.querySelector('.calc').dataset.modo = e.modo;
    if (Object.keys(er).length) { $('#res').innerHTML = `<p class="res-bloq">Corrija os campos destacados para ver o resultado.</p>`; return null; }
    const r = calcular(e);
    const VI = { viavel: ['Viável', 'Remuneração igual ou acima da meta.'], atencao: ['Atenção', 'Remuneração entre 80% e 100% da meta.'], inviavel: ['Inviável', r.saldo < 0 ? 'Saldo negativo: não cobre custos e impostos.' : 'Remuneração abaixo de 80% da meta.'] };
    const pct = Math.max(0, Math.min(150, r.porHora / (e.meta || 1) * 100));
    $('#res').innerHTML = `
      <div class="res-topo viab-${r.viabilidade}"><p class="res-rot">${e.modo === 'cobrar' ? 'Preço final sugerido' : 'Preço final avaliado'}</p><p class="res-valor">${brl(r.final)}</p>
        <p class="res-viab"><span class="pill pill-${{ viavel: 'ok', atencao: 'at', inviavel: 'al' }[r.viabilidade]}">${VI[r.viabilidade][0]}</span> ${VI[r.viabilidade][1]}</p>
        <div class="medidor" role="img" aria-label="${brl(r.porHora)} por hora, ${num(pct, 0)}% da meta"><span class="med-barra" style="width:${(pct / 1.5).toFixed(1)}%"></span><span class="med-meta" style="left:66.7%"></span></div>
        <p class="med-leg"><strong>${brl(r.porHora)}/h</strong> efetivos · meta ${brl(e.meta)}/h</p></div>
      ${r.abaixoMinimo ? `<p class="alerta" role="alert">Preço final abaixo do mínimo (${brl(r.minimo)}). ${e.desc > 0 ? 'O desconto compromete a meta.' : 'A meta por hora não será atingida.'}</p>` : ''}
      ${it?.preco_lancamento != null && e.modo === 'cobrar' && r.minimo > it.preco_lancamento ? `<p class="alerta alerta-suave">O mínimo calculado supera a referência do catálogo (${brl(it.preco_lancamento)}). Revise horas ou o preço de tabela.</p>` : ''}
      <dl class="res-lista">
        ${linha('Preço mínimo', brl(r.minimo), '', 'cobre meta, custos e impostos')}${linha('Preço sugerido', brl(r.sugerido), '', `mínimo + ${num(e.imprev, 0)}% de imprevistos`)}
        ${linha('Preço comercial', brl(r.comercial), '', e.proposto != null ? 'preço proposto' : `sugerido arredondado a ${brl(e.arred)}`)}
        ${e.desc > 0 ? linha('Desconto', '− ' + brl(r.desconto), '', num(e.desc, 1) + '%') : ''}
        ${linha('Preço final', brl(r.final), 'rl-forte')}${linha('Impostos estimados', '− ' + brl(r.impostos), '', num(e.taxa, 1) + '% provisórios')}
        ${linha('Custos totais', '− ' + brl(r.custos), '', 'diretos + rateio')}${linha('Saldo', brl(r.saldo), 'rl-forte')}
        ${linha('Remuneração efetiva', brl(r.porHora) + '/h', 'rl-forte', `${num(e.horas, 1)} h`)}
      </dl>
      <h3 class="res-sub">Condições de pagamento</h3><ul class="parcelas">${r.parcelas.map((p, i) => `<li><span>${i === 0 ? 'Entrada' : e.parcelas === 1 ? 'Na entrega' : 'Parcela ' + i}</span><strong>${brl(p)}</strong></li>`).join('')}</ul>`;
    return e;
  };
  f.addEventListener('input', render);
  $$('input[name=modo]', corpo).forEach(i => i.addEventListener('change', () => { $('.cab-adm .display').textContent = i.value === 'avaliar' ? 'Avaliar proposta' : 'Quanto cobrar?'; render(); }));
  $('#c-item').addEventListener('change', () => {
    const it = itens.find(i => i.id === $('#c-item').value);
    if (it?.horas_estimadas) $('#c-horas').value = String(it.horas_estimadas + (ctxBriefing?.estimativa.horas || 0)).replace('.', ',');
    if (it && $('input[name=modo]:checked').value === 'avaliar' && it.preco_lancamento) $('#c-proposto').value = String(it.preco_lancamento).replace('.', ',');
    render();
  });
  $('#salvar').addEventListener('click', async () => {
    const e = render(); if (!e) return aviso('Corrija os campos antes de salvar.', 'erro');
    try { await api('POST', '/admin/calcular', { ...e, salvar: true, titulo: $('#c-titulo').value, item_id: $('#c-item').value || null, briefing_id: origem === 'briefing' ? oid : null }); aviso('Cálculo salvo.'); calculadora(origem, oid); }
    catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  render();
}

/* ---------- Configurações, lixeira, auditoria e backups ---------- */
async function configuracoes() {
  const [cf, lix, aud, bks] = await Promise.all([api('GET', '/admin/configuracoes'), api('GET', '/admin/lixeira'), api('GET', '/admin/auditoria'), api('GET', '/admin/backups').catch(() => [])]);
  const c = (k, rot, suf) => `<div class="cc" data-campo="${k}"><label for="s-${k}">${rot}</label><div class="cc-in"><input id="s-${k}" inputmode="decimal" value="${String(cf[k] ?? '').replace('.', ',')}"><span class="suf">${suf}</span></div></div>`;
  const corpo = casca('configuracoes', `${cab('Sistema', 'Configurações')}
    <form id="f-conf" class="form-grade" novalidate>
      <fieldset class="cgrupo cc-largo"><legend>Padrões da calculadora</legend>
        ${c('meta_hora', 'Meta por hora', 'R$/h')}${c('taxa_tributaria', 'Reserva tributária', '%')}${c('reserva_imprevistos', 'Reserva de imprevistos', '%')}${c('rateio_fixo', 'Rateio fixo padrão', 'R$')}
        ${c('desconto', 'Desconto padrão', '%')}${c('entrada_percentual', 'Entrada', '%')}${c('parcelas_saldo', 'Parcelas do saldo', 'x')}${c('arredondamento', 'Arredondar para', 'R$')}</fieldset>
      <fieldset class="cgrupo cc-largo"><legend>Complexidade (pontos internos)</legend>
        <div class="cc" data-campo="complexidade_limites"><label for="s-media">Média a partir de</label><input id="s-media" inputmode="numeric" value="${cf.complexidade_limites.media}"></div>
        <div class="cc"><label for="s-alta">Alta a partir de</label><input id="s-alta" inputmode="numeric" value="${cf.complexidade_limites.alta}"></div></fieldset>
      <fieldset class="cgrupo cc-largo"><legend>Anexos e privacidade</legend>
        ${c('anexo_max_mb', 'Tamanho máximo por arquivo', 'MB')}${c('anexo_max_arquivos', 'Arquivos por briefing', 'máx.')}
        <div class="cc" data-campo="lgpd_versao"><label for="s-lgpd">Versão da política de privacidade</label><input id="s-lgpd" value="${esc(cf.lgpd_versao)}"></div></fieldset>
      <div class="acoes cc-largo"><button class="btn btn-pri" type="submit">Salvar configurações</button></div>
    </form>
    <div class="adm-grade">
      <section class="bloco"><h2>Backups</h2><p class="nota">Backup automático diário (worker agendado) e manual. Retenção de 30 dias.</p>
        <div class="acoes"><button class="btn btn-sec btn-p" id="bk-r2">Gravar backup agora</button><button class="btn btn-ter btn-p" id="bk-baixar">Baixar cópia</button></div>
        <ul class="hist">${bks.slice(0, 8).map(b => `<li><span>${esc(b.chave.split('/').pop())}</span><small>${(b.tamanho / 1024).toFixed(0)} KB</small></li>`).join('') || '<li>Nenhum backup gravado ainda.</li>'}</ul></section>
      <section class="bloco"><h2>Lixeira</h2><ul class="hist">${lix.slice(0, 30).map(i => `<li><span>${esc(i.titulo)} <small>(${esc(i.tipo)})</small></span><button class="lnk-btn" data-restaurar="${esc(i.tabela)}/${esc(i.id)}">Restaurar</button></li>`).join('') || '<li>Vazia.</li>'}</ul></section>
      <section class="bloco"><h2>Histórico de alterações</h2><ul class="hist">${aud.slice(0, 40).map(a => `<li><span>${esc(a.acao)} · ${esc(a.entidade)}<small class="sub">${esc(a.email || 'sistema')}</small></span><small>${dataHora(a.criado_em)}</small></li>`).join('')}</ul></section>
    </div>`);
  const f = $('#f-conf', corpo);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const g = k => lerNumero($('#s-' + k).value);
    const body = { meta_hora: g('meta_hora'), taxa_tributaria: g('taxa_tributaria'), reserva_imprevistos: g('reserva_imprevistos'), rateio_fixo: g('rateio_fixo'), desconto: g('desconto'),
      entrada_percentual: g('entrada_percentual'), parcelas_saldo: g('parcelas_saldo'), arredondamento: g('arredondamento'), anexo_max_mb: g('anexo_max_mb'), anexo_max_arquivos: g('anexo_max_arquivos'),
      complexidade_limites: { media: lerNumero($('#s-media').value), alta: lerNumero($('#s-alta').value) }, lgpd_versao: $('#s-lgpd').value.trim() };
    try { await api('PUT', '/admin/configuracoes', body); aviso('Configurações salvas.'); } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  $('#bk-r2', corpo).addEventListener('click', async () => { try { const r = await api('POST', '/admin/backup', {}); aviso('Backup gravado.'); configuracoes(); } catch (er) { aviso(er.message, 'erro'); } });
  $('#bk-baixar', corpo).addEventListener('click', async () => baixarJson(`jl-backup-${new Date().toISOString().slice(0, 10)}.json`, await api('GET', '/admin/backup')));
  $$('[data-restaurar]', corpo).forEach(b => b.addEventListener('click', async () => { await api('POST', `/admin/lixeira/${b.dataset.restaurar}/restaurar`, {}); aviso('Restaurado.'); catalogoCache = null; configuracoes(); }));
}

/* ---------- Inicialização ---------- */
function entrar() {
  telaEntrar(app, { titulo: 'Painel do estúdio.', admin: true, aoEntrar: async r => {
    if (r.papel !== 'admin') { aviso('Este e-mail não tem acesso à administração.', 'erro'); location.href = '/'; return; }
    eu = await api('GET', '/eu'); location.hash = '#/painel'; ir();
  } });
  animarFios();
}
const rotas = { entrar, painel, clientes, briefings, briefing, perguntas, catalogo: catalogoTela, calculadora, configuracoes };
const seguro = fn => async (...a) => {
  try { await fn(...a); }
  catch (er) {
    if (er.status === 401) { eu = null; location.hash = '#/entrar'; return; }
    if (er.status === 403) { app.innerHTML = `<section class="tela"><h1 class="display">Acesso restrito.</h1><p class="lead">${esc(er.message)}</p><a class="btn btn-pri" href="/">Ir para a área do cliente</a></section>`; return; }
    aviso(er.message, 'erro');
  }
};
for (const k of Object.keys(rotas)) rotas[k] = seguro(rotas[k]);
// Rotas com parâmetros de busca (#/briefings?status=x) usam só o nome antes do "?".
const rotasLimpa = new Proxy(rotas, { get: (t, k) => t[String(k).split('?')[0]], has: (t, k) => String(k).split('?')[0] in t });
const ir = roteador(rotasLimpa, 'painel', async nome => {
  if (nome !== 'entrar' && !eu) { location.hash = '#/entrar'; return false; }
  return true;
});
(async () => {
  try { eu = await api('GET', '/eu'); } catch { eu = null; }
  if (eu && eu.papel !== 'admin') { location.href = '/'; return; }
  ir();
})();
