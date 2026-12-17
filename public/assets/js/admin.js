import { $, $$, esc, api, chavePedido, fimPedido, aviso, mostrarErros, confirmar, dialogo, brl, brlSem, num, data, dataHora, quando, lerNumero, pc, I, btn, roteador, consulta, telaEntrar, copiar, baixarJson,
  marcarAmbiente, desenharMarca, acompanharLargura, contar, sparkline, posicionarAbas, reduzMovimento, vigiar, marcarSujo, iniciais, compacto } from './ui.js';
import { calcular, validarCalculo, montarEtapas, avaliarCondicao, validarResposta } from './nucleo.js';
import { campo, lerCampo, formatar, ligarEtapa } from './formulario.js';

const app = $('#app');
let eu = null, ambiente = null, catCache = null, primeira = true;
const STATUS = { rascunho: 'Em preenchimento', enviado: 'Novo', em_analise: 'Em análise', proposta: 'Proposta', arquivado: 'Arquivado' };
const PILL = { rascunho: '', enviado: 'novo', em_analise: 'at', proposta: 'ok', arquivado: 'neutro' };
const COMPLEX = { baixa: 'ok', media: 'at', alta: 'al' }, COMPLEX_TXT = { baixa: 'baixa', media: 'média', alta: 'alta' };
const STATUS_CAT = { disponivel: 'Disponível', aprendizado: 'Aprendizado', futuro: 'Futuro' };
const TIPOS = { texto: 'Texto curto', texto_longo: 'Texto longo', email: 'E-mail', telefone: 'Telefone', numero: 'Número', data: 'Data', escolha: 'Escolha única', multipla: 'Múltipla escolha', sim_nao: 'Sim ou não', escala: 'Escala', referencias: 'Referências visuais', anexo: 'Anexo' };
const COM_OPCOES = ['escolha', 'multipla', 'escala', 'referencias'];
const OPS = { igual: 'for', diferente: 'não for', contem: 'incluir', preenchido: 'for respondida', vazio: 'estiver em branco' };
const pill = (st, txt) => `<span class="pill ${PILL[st] ?? ''}">${esc(txt ?? STATUS[st])}</span>`;
async function catalogo(forcar) { if (!catCache || forcar) catCache = await api('GET', '/admin/catalogo'); return catCache; }
const nomeCat = (cats, s) => cats.find(c => c.slug === s)?.nome || (s === 'geral' ? 'Geral' : s === 'final' ? 'Anexos e observações' : s);
const servicos = (cats, lista) => esc(lista.map(s => nomeCat(cats, s)).join(', '));

/* ---------- Moldura: cabeçalho com a marca, navegação lateral, barra inferior no celular ---------- */
const MENU = [['painel', 'Painel', I.painel], ['clientes', 'Clientes', I.clientes], ['briefings', 'Briefings', I.briefings], ['perguntas', 'Perguntas', I.perguntas], ['catalogo', 'Catálogo e preços', I.catalogo], ['calculadora', 'Calculadora', I.calc], ['configuracoes', 'Configurações', I.config]];
const ABAS_CEL = [['painel', 'Painel', I.painel], ['clientes', 'Clientes', I.clientes], ['briefings', 'Briefings', I.briefings], ['calculadora', 'Calcular', I.calc]];
const MAIS_CEL = [['perguntas', 'Perguntas', I.perguntas], ['catalogo', 'Catálogo e preços', I.catalogo], ['configuracoes', 'Configurações', I.config], ['notificacoes', 'Notificações', I.sino]];
let rotaAtual = '', navAntes = null;
function casca(rota) {
  rotaAtual = rota;
  if (!$('.adm', app)) {
    app.innerHTML = `<div class="adm">
      <header class="adm-topo" id="topo">
        <div class="topo-dir">${ambiente !== 'producao' ? '<span class="amb">Ambiente de testes</span>' : ''}
          <button class="icone" type="button" id="b-notif" aria-label="Notificações" aria-haspopup="dialog">${I.sino}<span class="bolinha" hidden></span></button>
          <span class="avatar" title="${esc(eu.email)}">${esc(iniciais(eu.nome || eu.email))}</span></div>
      </header>
      <aside class="adm-nav" aria-label="Navegação principal">
        <nav class="nav"><span class="marcador" aria-hidden="true"></span>
          ${MENU.map(([r, n, ic]) => `<a href="#/${r}" data-rota="${r}">${ic}<span>${n}</span></a>`).join('')}
          <span class="etiqueta grupo">Próximas versões</span>
          <span class="breve">Propostas <small>V02</small></span><span class="breve">Projetos <small>V03</small></span><span class="breve">Financeiro <small>V03</small></span>
        </nav>
        <div class="pe"><div class="conta"><span class="avatar">${esc(iniciais(eu.nome || eu.email))}</span><span>${esc(eu.nome || 'Administração')}<br><small>${esc(eu.email)}</small></span></div>
          ${btn('ter', 'Sair', { attrs: 'data-sair' })}</div>
      </aside>
      <div class="adm-principal" id="principal"></div>
      <nav class="barra-abas" aria-label="Navegação principal">${ABAS_CEL.map(([r, n, ic]) => `<a href="#/${r}" data-rota="${r}">${ic}<span>${n}</span></a>`).join('')}
        <button type="button" id="b-mais" data-rota="mais" aria-haspopup="dialog">${I.mais}<span>Mais</span></button></nav>
    </div>`;
    desenharMarca($('#topo'), 'adm', { revelar: primeira, href: '#/painel' }); primeira = false;
    $('#b-notif').addEventListener('click', abrirNotificacoes);
    $('#b-mais').addEventListener('click', abrirMais);
    app.addEventListener('click', e => { if (e.target.closest('[data-sair]')) sair(); });
    contarNotificacoes();
  }
  const sec = rota === 'briefing' ? 'briefings' : rota;
  $$('[data-rota]', app).forEach(a => a.toggleAttribute('aria-current', a.dataset.rota === sec || (a.dataset.rota === 'mais' && MAIS_CEL.some(m => m[0] === sec))));
  $$('[data-rota][aria-current]', app).forEach(a => a.setAttribute('aria-current', 'page'));
  posicionarMarcador();
  return $('#principal');
}
function posicionarMarcador() {
  const m = $('.nav .marcador'), atual = $('.nav a[aria-current]');
  if (!m) return;
  if (!atual) { m.style.opacity = 0; return; }
  m.style.opacity = 1;
  const alvo = atual.offsetTop;
  if (navAntes == null || reduzMovimento()) { m.style.transition = 'none'; m.style.transform = `translateY(${alvo}px)`; m.offsetHeight; m.style.transition = ''; }
  else requestAnimationFrame(() => { m.style.transform = `translateY(${alvo}px)`; });
  navAntes = alvo;
}
// Página: trilha (com botão voltar), título, ações e conteúdo.
function pagina(rota, { trilha = [], titulo, acoes = '', conteudo = '' }) {
  const p = casca(rota);
  const volta = trilha.length ? trilha[trilha.length - 1] : null;
  p.innerHTML = `<header class="adm-cab"><div class="entra">
      ${volta ? `<nav class="migalhas" aria-label="Você está em"><a class="voltar" href="${volta[1]}">${I.voltar} ${esc(volta[0])}</a>
        ${trilha.length > 1 ? `<span class="esconde-cel">${trilha.map(([n, h]) => `<a href="${h}">${esc(n)}</a>`).join('<span class="sep">/</span>')}</span>` : ''}<span class="sep">/</span><span aria-current="page">${esc(tituloCurto(titulo))}</span></nav>` : ''}
      <h1 class="titulo">${titulo}</h1></div>
    ${acoes ? `<div class="acoes entra entra-2">${acoes}</div>` : ''}</header>
    <section class="adm-conteudo">${conteudo}</section>`;
  return p;
}
const tituloCurto = t => String(t).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').slice(0, 60);
// Volta para a lista com os filtros que estavam aplicados.
const lembrar = sec => { try { sessionStorage.setItem('lista-' + sec, location.hash); } catch {} };
const lista = (sec, padrao = `#/${sec}`) => { try { return sessionStorage.getItem('lista-' + sec) || padrao; } catch { return padrao; } };
async function sair() { try { await api('POST', '/auth/sair', {}); } catch {} eu = null; location.hash = '#/entrar'; location.reload(); }

/* ---------- Notificações ---------- */
async function contarNotificacoes() {
  try { const n = await api('GET', '/admin/notificacoes'); const b = $('#b-notif .bolinha'); if (b) { b.hidden = !n.nao_lidas; b.textContent = n.nao_lidas > 9 ? '9+' : n.nao_lidas; } return n; } catch { return null; }
}
const ROT_NOTIF = { novo_briefing: 'Briefing', exclusao: 'LGPD', backup: 'Backup', seguranca: 'Segurança', sistema: 'Sistema' };
function fechaFolha() { $('.folha')?.remove(); $('.veu')?.remove(); $('.menu-mais')?.remove(); }
async function abrirNotificacoes() {
  fechaFolha();
  const n = await contarNotificacoes(); if (!n) return;
  document.body.insertAdjacentHTML('beforeend', `<div class="veu"></div><section class="folha" role="dialog" aria-label="Notificações">
    <div class="folha-cab"><b>Notificações</b>${n.nao_lidas ? btn('ter', 'Marcar todas como lidas', { attrs: 'id="n-lidas"' }) : ''}</div>
    <ul>${n.itens.slice(0, 25).map(i => `<li class="${i.lida_em ? '' : 'nova'}"><a href="${esc(i.link || '#/notificacoes')}" data-id="${esc(i.id)}"><span class="m"></span><span class="t">${esc(i.titulo)}</span><small>${esc(ROT_NOTIF[i.tipo] || '')} · ${quando(i.criado_em)}${i.texto ? ' · ' + esc(i.texto) : ''}</small></a></li>`).join('') || '<li><span class="item"><span class="m"></span><small>Nenhuma notificação.</small></span></li>'}</ul>
    <p class="pe-f">O aviso por e-mail fica desligado até a ativação do envio de e-mail. <a href="#/configuracoes/notificacoes">Preferências</a></p></section>`);
  $('.veu').addEventListener('click', fechaFolha);
  $('.folha').addEventListener('click', async e => { const a = e.target.closest('a[data-id]'); if (a) { api('POST', '/admin/notificacoes/lidas', { id: a.dataset.id }).then(contarNotificacoes); fechaFolha(); } else if (e.target.closest('a')) fechaFolha(); });
  $('#n-lidas')?.addEventListener('click', async () => { await api('POST', '/admin/notificacoes/lidas', {}); fechaFolha(); contarNotificacoes(); });
  addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { fechaFolha(); removeEventListener('keydown', esc_); } });
}
function abrirMais() {
  fechaFolha();
  document.body.insertAdjacentHTML('beforeend', `<div class="veu"></div><nav class="menu-mais" aria-label="Mais opções"><div class="puxador"></div>
    ${MAIS_CEL.map(([r, n, ic]) => `<a href="#/${r}" ${rotaAtual === r ? 'aria-current="page"' : ''}>${ic}${n}</a>`).join('')}
    <button type="button" data-sair>${I.sair}Sair</button></nav>`);
  $('.veu').addEventListener('click', fechaFolha);
  $('.menu-mais').addEventListener('click', e => { if (e.target.closest('[data-sair]')) sair(); else if (e.target.closest('a')) fechaFolha(); });
}
async function notificacoes() {
  const n = await api('GET', '/admin/notificacoes');
  pagina('notificacoes', { trilha: [['Painel', '#/painel']], titulo: 'Notificações', acoes: n.nao_lidas ? btn('sec', 'Marcar todas como lidas', { attrs: 'id="n-todas"' }) : '',
    conteudo: `<section class="bloco"><h2>Recentes <a href="#/configuracoes/notificacoes">Preferências</a></h2><div class="bloco-corpo"><ul class="hist">${n.itens.map(i => `<li><span>${i.lida_em ? '' : '<span class="pill novo">nova</span> '}<a class="lnk" href="${esc(i.link || '#/painel')}">${esc(i.titulo)}</a><small class="sub">${esc(ROT_NOTIF[i.tipo] || '')}${i.texto ? ' · ' + esc(i.texto) : ''}</small></span><small>${dataHora(i.criado_em)}</small></li>`).join('') || '<li>Nenhuma notificação.</li>'}</ul>
      <p class="nota">Envio por e-mail desligado até a autorização do serviço de e-mail. As notificações aparecem aqui e no sino do cabeçalho.</p></div></section>` });
  $('#n-todas')?.addEventListener('click', async () => { await api('POST', '/admin/notificacoes/lidas', {}); contarNotificacoes(); notificacoes(); });
}

/* ---------- Painel ---------- */
const kpi = (cls, href, ic, rot, val, sub, serie, rodape, extra = '') => `<a class="kpi ${cls}" href="${href}"><div class="kpi-in"><span class="ic">${ic}</span><span class="k-rot">${rot}</span><span class="k-val num" data-valor="${val}">${val}</span><small>${sub}</small></div>${sparkline(serie)}<div class="rodape-k"><span>${rodape}</span>${extra}</div></a>`;
async function painel() {
  const r = await api('GET', '/admin/resumo'), cat = await catalogo();
  const h = new Date().getHours(), saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const nome = (eu.nome || '').split(' ')[0];
  const p = pagina('painel', {
    titulo: `${saud}${nome ? `, <em>${esc(nome)}.</em>` : '.'}`,
    acoes: btn('pri', 'Novo briefing', { href: '#/briefings/novo', icone: I.novo }) + btn('sec', 'Novo cliente', { href: '#/clientes/novo' }),
    conteudo: `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="gk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9BC0C9" stop-opacity=".28"/><stop offset="1" stop-color="#9BC0C9" stop-opacity="0"/></linearGradient></defs></svg>
    <div class="kpis entra entra-2">
      ${kpi('destaque', '#/briefings?status=enviado', I.briefings, 'Briefings novos', r.briefings_novos, 'aguardando sua análise', r.series.novos, 'Analisar agora →', r.novos_semana ? `<em>+${r.novos_semana} em 7 dias</em>` : '')}
      ${kpi('', '#/briefings?status=rascunho', I.perguntas, 'Em preenchimento', r.em_preenchimento, 'briefings em aberto', r.series.preench, 'Ver quem falta →')}
      ${kpi('', '#/briefings?status=em_analise', I.calc, 'Em análise', r.em_analise, 'a precificar', r.series.analise, 'Precificar →')}
      ${kpi('', '#/clientes', I.clientes, 'Clientes ativos', r.clientes, r.clientes_mes ? `${r.clientes_mes} novo${r.clientes_mes > 1 ? 's' : ''} neste mês` : 'nenhum novo neste mês', r.series.clientes, 'Ver clientes →', r.clientes_ficticios ? `<em>+${r.clientes_ficticios} de teste</em>` : '')}
    </div>
    <p class="nota" style="margin:-10px 0 18px">Gráficos dos últimos 7 dias, com os dados reais do sistema.</p>
    <div class="grade">
      <section class="bloco entra entra-3" aria-labelledby="t-rec"><h2 id="t-rec">Briefings recentes <a href="#/briefings">Ver todos</a></h2>
        ${r.recentes.length ? `<div class="tab-rol"><table class="tab"><thead><tr><th scope="col">Cliente</th><th scope="col" class="esconde-cel">Serviços</th><th scope="col">Situação</th><th scope="col" class="esconde-cel">Questionário</th><th scope="col" class="esconde-cel">Data</th></tr></thead><tbody>
        ${r.recentes.map(b => `<tr><td><a href="#/briefing/${esc(b.id)}">${esc(b.empresa || b.cliente)}</a><small>${esc(b.empresa ? b.cliente : (b.origem === 'admin' ? 'criado no painel' : ''))}</small></td><td class="esconde-cel">${servicos(cat.categorias, b.categorias)}</td>
          <td>${pill(b.status)}</td><td class="esconde-cel num">${b.versao ? 'v' + b.versao : '—'}</td><td class="esconde-cel num">${quando(b.enviado_em || b.atualizado_em)}</td></tr>`).join('')}
        </tbody></table></div>` : `<div class="estado-vazio"><b>Nenhum briefing ainda.</b>Crie o primeiro pelo painel ou compartilhe a área do cliente.<div class="acoes" style="justify-content:center;margin-top:14px">${btn('pri', 'Novo briefing', { href: '#/briefings/novo', icone: I.novo })}</div></div>`}
      </section>
      <div class="coluna">
        <section class="bloco entra entra-3" aria-labelledby="t-at"><h2 id="t-at">Precisa da sua atenção</h2><div class="bloco-corpo"><ul class="atencao">
          ${r.atencao.map(a => `<li class="${a.nivel}"><div><b>${esc(a.titulo)}</b><span>${esc(a.texto)}${a.data ? ' ' + quando(a.data) + '.' : ''}</span></div>${btn('ter', esc(a.acao), { href: a.link })}</li>`).join('') || '<li class="ok"><div><b>Tudo em dia</b><span>Nada pendente agora.</span></div></li>'}
        </ul></div></section>
        ${r.proximo ? `<section class="proximo entra entra-4" aria-labelledby="t-prox"><span class="etiqueta">Próximo passo sugerido</span>
          <b id="t-prox">${r.proximo.status === 'em_analise' ? 'Precificar' : 'Analisar'} o briefing de ${esc(r.proximo.empresa || r.proximo.nome)}</b>
          <p>${STATUS[r.proximo.status]} desde ${quando(r.proximo.status === 'enviado' ? r.proximo.enviado_em : r.proximo.atualizado_em)}. ${servicos(cat.categorias, r.proximo.categorias)} · questionário v${r.proximo.versao || '?'}.</p>
          ${r.proximo.status === 'em_analise' ? btn('sec', 'Abrir na calculadora', { href: `#/calculadora/briefing/${esc(r.proximo.id)}` }) : btn('sec', 'Abrir briefing', { href: `#/briefing/${esc(r.proximo.id)}` })}</section>`
          : `<section class="proximo entra entra-4"><span class="etiqueta">Próximo passo sugerido</span><b>Cadastrar um cliente e criar um briefing</b><p>Você também pode testar a área do cliente com um cliente fictício.</p>${btn('sec', 'Novo cliente', { href: '#/clientes/novo' })}</section>`}
      </div>
    </div>`
  });
  $$('.k-val', p).forEach(dd => { const v = Number(dd.dataset.valor); dd.dataset.atual = 0; dd.textContent = '0'; contar(dd, v, 1100); });
}

/* ---------- Clientes ---------- */
const SITUACOES = [['', 'Todos'], ['aberto', 'Com briefing em aberto'], ['consentimento', 'Consentimento pendente'], ['exclusao', 'Pediu exclusão'], ['ficticios', 'Fictícios (teste)']];
const selosCliente = c => `${c.ficticio ? '<span class="pill neutro">fictício</span> ' : ''}${c.exclusao_solicitada_em ? '<span class="pill al">pediu exclusão</span> ' : ''}${!c.consentimento_em && !c.ficticio ? '<span class="pill at">consentimento pendente</span>' : ''}`;
async function clientes(id, sub) {
  if (id === 'novo') return formCliente(null);
  if (id && sub === 'editar') return formCliente((await api('GET', `/admin/clientes/${id}`)).cliente);
  if (id) return fichaCliente(id, sub);
  lembrar('clientes');
  const q = consulta(), sit = q.get('situacao') || '', busca = q.get('busca') || '';
  const p = pagina('clientes', { trilha: [['Painel', '#/painel']], titulo: 'Clientes', acoes: btn('pri', 'Novo cliente', { href: '#/clientes/novo', icone: I.novo }),
    conteudo: `<div class="barra-lista"><form class="busca" role="search" id="f-busca">${I.busca}<label class="sr" for="busca">Buscar clientes</label><input id="busca" type="search" placeholder="Buscar por nome, empresa, e-mail ou WhatsApp" value="${esc(busca)}"></form>
        ${btn('ter', 'Lixeira', { href: '#/configuracoes/lixeira' })}</div>
      <nav class="filtros" aria-label="Situação">${SITUACOES.map(([k, n]) => `<a href="#/clientes${k ? '?situacao=' + k : ''}" ${sit === k ? 'aria-current="true"' : ''}>${n}</a>`).join('')}</nav>
      <section class="bloco"><div class="tab-rol" id="lista"><p class="carregando">Carregando…</p></div></section>` });
  const carregar = async () => {
    const termo = $('#busca').value.trim();
    const rs = await api('GET', `/admin/clientes?busca=${encodeURIComponent(termo)}${sit ? '&situacao=' + sit : ''}`);
    $('#lista', p).innerHTML = rs.length ? `<table class="tab"><thead><tr><th scope="col">Cliente</th><th scope="col" class="esconde-cel">Contato</th><th scope="col" class="num">Briefings</th><th scope="col" class="esconde-cel">Último briefing</th></tr></thead><tbody>
      ${rs.map(c => `<tr><td><a href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a><small>${esc(c.empresa || '')}</small>${selosCliente(c) ? `<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">${selosCliente(c)}</div>` : ''}</td>
        <td class="esconde-cel">${esc(c.email || '—')}<small>${esc(c.whatsapp || c.telefone || '')}</small></td><td class="num">${c.briefings}</td><td class="esconde-cel">${c.ultimo_briefing ? quando(c.ultimo_briefing) : '—'}</td></tr>`).join('')}</tbody></table>`
      : `<div class="estado-vazio"><b>${termo || sit ? 'Nenhum cliente encontrado.' : 'Nenhum cliente ainda.'}</b>${termo || sit ? 'Tente outra busca ou filtro.' : 'Cadastre o primeiro cliente.'}</div>`;
  };
  let t; $('#busca').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const v = $('#busca').value.trim(); history.replaceState(null, '', `#/clientes?${new URLSearchParams({ ...(sit ? { situacao: sit } : {}), ...(v ? { busca: v } : {}) })}`); lembrar('clientes'); carregar(); }, 300); });
  $('#f-busca').addEventListener('submit', e => { e.preventDefault(); carregar(); });
  await carregar();
}
const CAMPOS_CLI = [['nome', 'Nome *', 'text', 'name'], ['empresa', 'Empresa', 'text', 'organization'], ['email', 'E-mail', 'email', 'email'], ['whatsapp', 'WhatsApp', 'tel', 'tel'], ['telefone', 'Telefone', 'tel', 'off'], ['documento', 'CPF ou CNPJ', 'text', 'off'], ['segmento', 'Segmento', 'text', 'off'], ['cidade', 'Cidade', 'text', 'address-level2']];
function formCliente(c) {
  const volta = c ? `#/clientes/${c.id}` : lista('clientes');
  const p = pagina('clientes', { trilha: [['Clientes', lista('clientes')], ...(c ? [[c.nome, `#/clientes/${c.id}`]] : [])], titulo: c ? 'Editar cliente' : 'Novo cliente',
    conteudo: `<form id="f-cli" class="brief" novalidate>
      <div class="grupo-f dois"><div class="tit"><span class="n">1</span>Dados de contato <small>* obrigatório</small></div>
        ${CAMPOS_CLI.map(([k, r, t, ac]) => `<div class="campo" data-campo="${k}"><label for="c-${k}">${r}</label><div class="entrada"><input id="c-${k}" type="${t}" autocomplete="${ac}" value="${esc(c?.[k] ?? '')}" ${k === 'email' ? 'inputmode="email"' : t === 'tel' ? 'inputmode="tel"' : ''}></div>${k === 'email' ? '<p class="ajuda">Com e-mail, o cliente pode entrar na área do cliente e ver os próprios briefings.</p>' : ''}</div>`).join('')}
      </div>
      <div class="grupo-f dois"><div class="tit"><span class="n">2</span>Uso interno</div>
        <div class="campo largo" data-campo="observacoes_internas"><label for="c-observacoes_internas">Observações internas</label><textarea id="c-observacoes_internas" rows="4">${esc(c?.observacoes_internas ?? '')}</textarea><p class="ajuda">Nunca aparecem para o cliente.</p></div>
        <div class="largo"><label class="alternar"><input type="checkbox" id="c-ficticio" ${c?.ficticio ? 'checked' : ''}><span class="trilho"></span><span>Cliente fictício (só para testes)</span></label>
          <p class="ajuda" style="margin-top:6px">Fica fora dos indicadores e permite gerar o acesso de teste à área do cliente no ambiente de testes.</p></div>
      </div>
      <div class="rodape-acao"><span>${c ? 'O consentimento LGPD só é registrado quando o próprio cliente aceita.' : 'O cliente aceita a política de privacidade no primeiro acesso.'}</span><div class="acoes">${btn('ter', 'Cancelar', { href: volta })}${btn('pri', 'Salvar cliente', { submit: true })}</div></div>
    </form>` });
  const f = $('#f-cli', p); vigiar(f); let salvando = false;
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const body = Object.fromEntries([...CAMPOS_CLI.map(x => x[0]), 'observacoes_internas'].map(k => [k, $('#c-' + k).value]));
    body.ficticio = $('#c-ficticio').checked;
    if (salvando) return; // evita dois pedidos com clique duplo ou Enter repetido
    salvando = true; const bt = $$('.rodape-acao button', f); bt.forEach(x => { x.disabled = true; });
    const criar = async confirmar => api('POST', '/admin/clientes', { ...body, chave_criacao: chavePedido('novo-cliente', body), ...(confirmar ? { confirmar_parecido: true } : {}) });
    try {
      let r;
      if (c) r = await api('PUT', `/admin/clientes/${c.id}`, body);
      else {
        try { r = await criar(false); }
        catch (er) {
          if (er.status !== 409 || !er.parecido) throw er;
          if (!(await confirmar(`${er.message} Quer mesmo cadastrar outro cliente com esse nome?`, 'Cadastrar mesmo assim', { titulo: 'Cliente com o mesmo nome' }))) { marcarSujo(false); location.hash = `#/clientes/${er.parecido[0].id}`; return; }
          r = await criar(true);
        }
        fimPedido('novo-cliente');
      }
      marcarSujo(false); aviso('Cliente salvo.'); location.hash = `#/clientes/${c ? c.id : r.id}`;
    } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
    finally { salvando = false; bt.forEach(x => { x.disabled = false; }); }
  });
}
const ACOES = { criar: 'Criado', atualizar: 'Alterado', excluir: 'Movido para a lixeira', restaurar: 'Restaurado', login: 'Entrou', enviar: 'Briefing enviado pelo cliente', concluir: 'Preenchimento concluído no painel', status: 'Situação alterada',
  preencher: 'Respostas salvas no painel', duplicar: 'Duplicado', gerar_link: 'Link de acesso gerado', entrar_link: 'Entrou por link', exportar: 'Dados exportados', solicitar_exclusao: 'Pediu exclusão dos dados', anexar: 'Anexo enviado',
  servicos: 'Serviços alterados', publicar: 'Versão publicada', reordenar: 'Ordem alterada', baixar: 'Cópia baixada', gravar: 'Backup gravado', ativar: 'Ativada', desativar: 'Desativada', encerrar_sessao: 'Sessão encerrada', encerrar_sessoes: 'Outras sessões encerradas' };
const ENTIDADES = { cliente: 'cliente', briefing: 'briefing', pergunta: 'pergunta', item: 'item do catálogo', categoria: 'serviço', calculo: 'cálculo', configuracoes: 'configurações', backup: 'backup', usuario: 'acesso', questionario: 'questionário', link: 'link', anexo: 'anexo' };
async function fichaCliente(id, aba = 'dados') {
  const [d, cat] = await Promise.all([api('GET', `/admin/clientes/${id}`), catalogo()]);
  const c = d.cliente;
  const ABAS = [['dados', 'Dados'], ['briefings', `Briefings (${d.briefings.length})`], ['historico', 'Histórico']];
  const FUT = [['Propostas', 'V02'], ['Projetos', 'V03'], ['Documentos', 'futuro']];
  const teste = d.ambiente === 'teste' && c.ficticio;
  let corpo = '';
  if (aba === 'briefings') corpo = d.briefings.length ? `<ul class="lista-proj">${d.briefings.map(b => `<li><a href="#/briefing/${esc(b.id)}"><span class="proj-nome">${servicos(cat.categorias, b.categorias)}</span><span class="proj-meta">${b.enviado_em ? 'Enviado ' + quando(b.enviado_em) : 'Criado ' + quando(b.criado_em)} · questionário v${b.versao || '?'}${b.origem === 'admin' ? ' · criado no painel' : ''}</span>${pill(b.status)}<span class="proj-acao">Abrir →</span></a></li>`).join('')}</ul>`
    : `<div class="estado-vazio"><b>Nenhum briefing.</b>Crie um briefing para este cliente.<div class="acoes" style="justify-content:center;margin-top:14px">${btn('pri', 'Novo briefing', { href: `#/briefings/novo?cliente=${esc(c.id)}`, icone: I.novo })}</div></div>`;
  else if (aba === 'historico') corpo = `<section class="bloco"><div class="bloco-corpo"><ul class="hist">${d.historico.map(h => `<li><span>${esc(ACOES[h.acao] || h.acao)} · ${esc(ENTIDADES[h.entidade] || h.entidade)}<small class="sub">${esc(h.email || 'sistema')}</small></span><small>${dataHora(h.criado_em)}</small></li>`).join('') || '<li>Sem registros.</li>'}</ul></div></section>`;
  else corpo = `${c.excluido_em ? '<p class="alerta">Este cliente está na lixeira. Restaure em Configurações > Lixeira.</p>' : ''}
    ${c.exclusao_solicitada_em ? `<p class="alerta">Pediu a exclusão dos dados ${quando(c.exclusao_solicitada_em)}. Exporte os dados, confira obrigações legais e então mova para a lixeira.</p>` : ''}
    ${!c.consentimento_em && !c.ficticio ? '<p class="alerta at">Consentimento LGPD pendente: será registrado quando o próprio cliente aceitar a política no primeiro acesso (código ou link).</p>' : ''}
    <div class="grade">
      <section class="bloco"><h2>Contato</h2><div class="bloco-corpo"><dl class="ficha">
        ${CAMPOS_CLI.slice(1).map(([k, r]) => `<div><dt>${r}</dt><dd>${esc(c[k] || '—')}</dd></div>`).join('')}
        <div><dt>Consentimento LGPD</dt><dd>${c.consentimento_em ? `${data(c.consentimento_em)} (versão ${esc(c.consentimento_versao)})` : c.ficticio ? 'Não se aplica (fictício)' : '<span class="txt-at">Pendente</span>'}</dd></div>
        <div><dt>Acesso à área do cliente</dt><dd>${d.acesso ? `${d.acesso.ativo ? 'Ativo' : 'Bloqueado'} · último acesso ${d.acesso.ultimo_acesso ? quando(d.acesso.ultimo_acesso) : 'nunca'}` : 'Sem e-mail cadastrado'}</dd></div>
      </dl></div></section>
      <div class="coluna">
        <section class="bloco"><h2>Observações internas</h2><div class="bloco-corpo"><p class="pre">${esc(c.observacoes_internas || '—')}</p></div></section>
        <section class="bloco"><h2>Ações</h2><div class="bloco-corpo"><div class="acoes" style="flex-direction:column;align-items:flex-start">
          ${btn('ter', 'Exportar dados (LGPD)', { attrs: 'id="exportar"' })}
          ${teste ? btn('ter', 'Gerar acesso de teste (30 min)', { attrs: 'id="teste"' }) : ''}
          ${c.excluido_em ? '' : btn('ter', 'Mover para a lixeira', { attrs: 'id="excluir"', cls: 'btn-perigo' })}</div>
          ${d.ambiente === 'teste' && !c.ficticio ? '<p class="nota">Acesso de teste disponível só para clientes marcados como fictícios.</p>' : ''}</div></section>
      </div>
    </div>`;
  const p = pagina('clientes', { trilha: [['Clientes', lista('clientes')]], titulo: esc(c.nome) + (c.empresa ? ` <em>· ${esc(c.empresa)}</em>` : ''),
    acoes: (c.excluido_em ? '' : btn('pri', 'Novo briefing', { href: `#/briefings/novo?cliente=${esc(c.id)}`, icone: I.novo }) + btn('sec', 'Editar', { href: `#/clientes/${esc(c.id)}/editar`, icone: I.editar })),
    conteudo: `<div class="abas" role="tablist" aria-label="Ficha do cliente" style="margin-bottom:18px">${ABAS.map(([k, n]) => `<a role="tab" href="#/clientes/${esc(c.id)}/${k}" aria-selected="${aba === k}">${n}</a>`).join('')}
      ${FUT.map(([n, v]) => `<a role="tab" aria-disabled="true" title="Previsto para ${v}">${n}<small>${v}</small></a>`).join('')}</div>${corpo}` });
  posicionarAbas($('.abas', p));
  $('#exportar', p)?.addEventListener('click', async () => baixarJson(`cliente-${c.id}.json`, await api('GET', `/admin/clientes/${c.id}/exportar`)));
  $('#excluir', p)?.addEventListener('click', async () => {
    if (!(await confirmar(`Mover ${c.nome} para a lixeira? O acesso do cliente fica bloqueado e os briefings saem das listas. Dá para restaurar em Configurações > Lixeira, com tudo de volta.`, 'Mover para a lixeira', { perigo: true }))) return;
    await api('DELETE', `/admin/clientes/${c.id}`); aviso('Cliente movido para a lixeira.'); location.hash = lista('clientes');
  });
  $('#teste', p)?.addEventListener('click', async () => mostrarLink(await api('POST', `/admin/clientes/${c.id}/acesso-teste`, {}), 'Acesso de teste à área do cliente', 'Uso único, vale por 30 minutos e só funciona no ambiente de testes. Abra numa janela anônima para não sair do painel.'));
}
function mostrarLink(r, titulo, texto) {
  const url = location.origin + r.caminho;
  return dialogo(`<h2>${esc(titulo)}</h2><p>${esc(texto)}</p><div class="link-gerado num">${esc(url)}</div><p class="nota">Válido até ${dataHora(r.expira_em)}. Guardamos só uma versão cifrada do link: se perder, gere outro.</p>
    <div class="dialogo-acoes"><button class="btn btn-ter" value="ok">Fechar</button><button class="btn btn-pri" type="button" id="copiar-link"><span>Copiar link</span></button></div>`,
    { aoAbrir: d => $('#copiar-link', d).addEventListener('click', () => copiar(url, 'Link copiado.')) });
}

/* ---------- Briefings ---------- */
async function briefings(id, sub) {
  if (id === 'novo') return novoBriefing();
  if (id && sub === 'preencher') return preencher(id);
  if (id) return briefing(id);
  lembrar('briefings');
  const q = consulta(), st = q.get('status') || '', busca = q.get('busca') || '';
  const cat = await catalogo();
  const p = pagina('briefings', { trilha: [['Painel', '#/painel']], titulo: 'Briefings', acoes: btn('pri', 'Novo briefing', { href: '#/briefings/novo', icone: I.novo }),
    conteudo: `<div class="barra-lista"><form class="busca" role="search" id="f-busca">${I.busca}<label class="sr" for="busca">Buscar briefings</label><input id="busca" type="search" placeholder="Buscar por cliente, empresa ou serviço" value="${esc(busca)}"></form>${btn('ter', 'Lixeira', { href: '#/configuracoes/lixeira' })}</div>
      <nav class="filtros" id="filtros" aria-label="Situação"></nav><section class="bloco"><div class="tab-rol" id="lista"><p class="carregando">Carregando…</p></div></section>` });
  const carregar = async () => {
    const termo = $('#busca').value.trim();
    const r = await api('GET', `/admin/briefings?busca=${encodeURIComponent(termo)}${st ? '&status=' + st : ''}`);
    const total = Object.values(r.contagem).reduce((a, b) => a + b, 0);
    $('#filtros', p).innerHTML = `<a href="#/briefings" ${!st ? 'aria-current="true"' : ''}>Todos <small>${total}</small></a>${Object.entries(STATUS).map(([k, n]) => `<a href="#/briefings?status=${k}" ${st === k ? 'aria-current="true"' : ''}>${n} <small>${r.contagem[k] || 0}</small></a>`).join('')}`;
    $('#lista', p).innerHTML = r.itens.length ? `<table class="tab"><thead><tr><th scope="col">Cliente</th><th scope="col" class="esconde-cel">Serviços</th><th scope="col">Situação</th><th scope="col" class="esconde-cel">Complexidade</th><th scope="col" class="esconde-cel">Questionário</th><th scope="col" class="esconde-cel">Data</th></tr></thead><tbody>
      ${r.itens.map(b => `<tr><td><a href="#/briefing/${esc(b.id)}">${esc(b.empresa || b.cliente)}</a><small>${esc(b.empresa ? b.cliente : '')}${b.origem === 'admin' ? `${b.empresa ? ' · ' : ''}criado no painel` : ''}</small></td><td class="esconde-cel">${servicos(cat.categorias, b.categorias)}</td><td>${pill(b.status)}</td>
        <td class="esconde-cel">${b.complexidade ? `<span class="pill ${COMPLEX[b.complexidade]}">${COMPLEX_TXT[b.complexidade]}</span>` : '—'}</td><td class="esconde-cel num">${b.versao ? 'v' + b.versao : '—'}</td><td class="esconde-cel num">${quando(b.enviado_em || b.atualizado_em)}</td></tr>`).join('')}</tbody></table>`
      : `<div class="estado-vazio"><b>Nenhum briefing ${st || termo ? 'neste filtro' : 'ainda'}.</b>${st || termo ? 'Tente outro filtro.' : 'Crie o primeiro pelo botão “Novo briefing”.'}</div>`;
  };
  let t; $('#busca').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const v = $('#busca').value.trim(); history.replaceState(null, '', `#/briefings?${new URLSearchParams({ ...(st ? { status: st } : {}), ...(v ? { busca: v } : {}) })}`); lembrar('briefings'); carregar(); }, 300); });
  $('#f-busca').addEventListener('submit', e => { e.preventDefault(); carregar(); });
  await carregar();
}
async function novoBriefing() {
  const pre = consulta().get('cliente') || '';
  const [cls, cat] = await Promise.all([api('GET', '/admin/clientes?busca='), catalogo()]);
  const ordenados = [...cls].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const p = pagina('briefings', { trilha: [['Briefings', lista('briefings')]], titulo: 'Novo <em>briefing</em>',
    conteudo: `<form id="f-novo" class="brief" novalidate>
      <div class="grupo-f dois"><div class="tit"><span class="n">1</span>Para quem</div>
        <div class="largo"><div class="abas" role="tablist" aria-label="Cliente"><button type="button" role="tab" data-modo="existente" aria-selected="${!!(pre || ordenados.length)}">Cliente cadastrado</button><button type="button" role="tab" data-modo="novo" aria-selected="${!(pre || ordenados.length)}">Cadastrar novo</button></div></div>
        <div class="campo largo" data-campo="cliente_id" id="m-existente"><label for="n-cliente">Cliente</label><select id="n-cliente"><option value="">Escolha…</option>${ordenados.map(c => `<option value="${esc(c.id)}" ${c.id === pre ? 'selected' : ''}>${esc(c.nome)}${c.empresa ? ' · ' + esc(c.empresa) : ''}${c.ficticio ? ' (fictício)' : ''}</option>`).join('')}</select></div>
        <div id="m-novo" class="largo form-grade" hidden>
          <div class="campo" data-campo="nome"><label for="n-nome">Nome *</label><div class="entrada"><input id="n-nome" autocomplete="off"></div></div>
          <div class="campo" data-campo="empresa"><label for="n-empresa">Empresa</label><div class="entrada"><input id="n-empresa"></div></div>
          <div class="campo" data-campo="email"><label for="n-email">E-mail</label><div class="entrada"><input id="n-email" type="email" inputmode="email"></div><p class="ajuda">Necessário para enviar o link de preenchimento.</p></div>
          <div class="campo" data-campo="whatsapp"><label for="n-whats">WhatsApp</label><div class="entrada"><input id="n-whats" type="tel" inputmode="tel"></div></div>
          <div class="largo"><label class="alternar"><input type="checkbox" id="n-fic"><span class="trilho"></span><span>Cliente fictício (só para testes)</span></label></div>
        </div>
      </div>
      <div class="grupo-f dois"><div class="tit"><span class="n">2</span>Serviços <small>um ou mais</small></div>
        <fieldset class="campo largo" data-campo="categorias"><legend class="sr">Serviços</legend><div class="chips">${cat.categorias.map(c => `<label class="chip"><input type="checkbox" name="cats" value="${esc(c.slug)}"><span>${esc(c.nome)}${c.status !== 'disponivel' ? ` <small class="txt-at">(${STATUS_CAT[c.status].toLowerCase()})</small>` : ''}</span></label>`).join('')}</div>
          <p class="ajuda">Perguntas em comum entre serviços aparecem uma vez só.</p></fieldset>
      </div>
      <div class="rodape-acao"><span>O briefing usa a versão atual do questionário.</span><div class="acoes">${btn('sec', 'Criar e gerar link para o cliente', { attrs: 'data-depois="link"', icone: I.link })}${btn('pri', 'Criar e preencher agora', { submit: true })}</div></div>
    </form>` });
  const f = $('#f-novo', p); vigiar(f);
  let modo = pre || ordenados.length ? 'existente' : 'novo';
  const trocar = m => { modo = m; $$('[data-modo]', f).forEach(b => b.setAttribute('aria-selected', String(b.dataset.modo === m))); $('#m-existente').hidden = m !== 'existente'; $('#m-novo').hidden = m !== 'novo'; posicionarAbas($('.abas', f)); };
  $$('[data-modo]', f).forEach(b => b.addEventListener('click', () => trocar(b.dataset.modo))); trocar(modo);
  let criando = false;
  const criar = async depois => {
    if (criando) return; // evita criar dois briefings com clique duplo
    criando = true; const botoes = $$('.rodape-acao button', f); botoes.forEach(b => { b.disabled = true; });
    const body = { categorias: $$('input[name=cats]:checked', f).map(i => i.value) };
    if (modo === 'existente') body.cliente_id = $('#n-cliente').value;
    else body.novo_cliente = { nome: $('#n-nome').value, empresa: $('#n-empresa').value, email: $('#n-email').value, whatsapp: $('#n-whats').value, ficticio: $('#n-fic').checked };
    body.chave_criacao = chavePedido('novo-briefing', body);
    try {
      let r;
      try { r = await api('POST', '/admin/briefings', body); }
      catch (er) {
        if (er.status !== 409 || !er.equivalente) throw er;
        // Já existe briefing em preenchimento com o mesmo serviço: oferece abrir o existente em vez de criar outro.
        const eq = er.equivalente;
        const escolha = await dialogo(`<h2>Briefing já em preenchimento</h2><p>${esc(er.message)} Criado ${esc(quando(eq.criado_em))}.</p>
          <p class="nota">Para não duplicar, abra o existente${depois === 'link' ? ' e gere o link a partir dele' : ''}. Se for mesmo um projeto diferente, crie outro.</p>
          <div class="dialogo-acoes"><button class="btn btn-ter" value="nao">Cancelar</button><button class="btn btn-sec" value="criar"><span>Criar outro mesmo assim</span></button><button class="btn btn-pri" value="abrir" autofocus><span>Abrir briefing existente</span></button></div>`);
        if (escolha === 'abrir') {
          fimPedido('novo-briefing'); marcarSujo(false);
          if (depois === 'link') { try { await mostrarLink(await api('POST', `/admin/briefings/${eq.id}/link`, {}), 'Link para o cliente preencher', 'Link do briefing que já estava em preenchimento. Uso único, vale por 7 dias.'); } catch (e2) { aviso(e2.message, 'erro'); } }
          location.hash = `#/briefing/${eq.id}`; return;
        }
        if (escolha !== 'criar') return;
        r = await api('POST', '/admin/briefings', { ...body, criar_outro: true });
      }
      fimPedido('novo-briefing'); marcarSujo(false); catCache = null;
      if (depois === 'link') {
        try { await mostrarLink(await api('POST', `/admin/briefings/${r.id}/link`, {}), 'Link para o cliente preencher', 'Envie este link ao cliente (WhatsApp ou e-mail). Uso único, vale por 7 dias; o cliente aceita a política de privacidade ao entrar.'); }
        catch (er) { aviso(`Briefing criado, mas o link não foi gerado: ${er.message}`, 'erro'); }
        location.hash = `#/briefing/${r.id}`;
      } else location.hash = `#/briefings/${r.id}/preencher`;
    } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
    finally { criando = false; botoes.forEach(b => { b.disabled = false; }); }
  };
  f.addEventListener('submit', e => { e.preventDefault(); criar('preencher'); });
  $('[data-depois="link"]', f).addEventListener('click', () => criar('link'));
}
async function briefing(id) {
  const [d, cat] = await Promise.all([api('GET', `/admin/briefings/${id}`), catalogo()]);
  const b = d.briefing, rascunho = b.status === 'rascunho';
  const fmt = p => p.tipo === 'anexo' ? formatar(p, null, d.anexos).replace(/>([^<]+)</g, '>$1<') : formatar({ ...p, opcoes: p.opcoes }, p.valor, d.anexos);
  const anexoLink = p => { const a = d.anexos.filter(x => x.chave_pergunta === p.chave); return a.length ? a.map(x => `<a class="lnk" href="/api/arquivos/${esc(x.id)}">${esc(x.nome)}</a>`).join(', ') : '<span class="vazio">Nenhum arquivo</span>'; };
  const p = pagina('briefings', { trilha: [['Briefings', lista('briefings')]], titulo: `${esc(b.empresa || b.cliente)}${b.empresa ? ` <em>· ${esc(b.cliente)}</em>` : ''}`,
    acoes: rascunho ? btn('pri', 'Continuar preenchimento', { href: `#/briefings/${esc(b.id)}/preencher`, icone: I.editar }) + btn('sec', 'Link para o cliente', { attrs: 'id="link"', icone: I.link })
      : btn('pri', 'Precificar', { href: `#/calculadora/briefing/${esc(b.id)}`, icone: I.calc }) + btn('sec', 'Copiar consolidado', { attrs: 'id="consolidado"', icone: I.copiar }),
    conteudo: `${b.cliente_excluido ? '<p class="alerta">O cliente deste briefing está na lixeira.</p>' : ''}
    ${rascunho ? `<p class="faixa faixa-at"><b>Em preenchimento.</b> Use “Continuar preenchimento” e, na última etapa, “Concluir e enviar briefing”. Ou gere o “Link para o cliente” preencher e enviar.</p>`
      : b.status === 'enviado' ? `<p class="faixa faixa-ok"><b>Briefing recebido${b.enviado_em ? ` em ${dataHora(b.enviado_em)}` : ''}.</b> Próximo passo: analisar as respostas e precificar.</p>` : ''}
    <section class="bloco" style="margin-bottom:22px"><div class="bloco-corpo">
      <dl class="ficha ficha-linha">
        <div><dt>Serviços</dt><dd>${servicos(cat.categorias, b.categorias)}</dd></div>
        <div><dt>Situação</dt><dd><label class="sr" for="status">Situação</label><select id="status" class="sel" style="padding-block:6px">${Object.entries(STATUS).map(([k, n]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></dd></div>
        <div><dt>Questionário</dt><dd>versão ${b.versao}${b.versao_atual && b.versao_atual !== b.versao ? ` <small class="sub">atual: v${b.versao_atual}</small>` : ''}</dd></div>
        <div><dt>Origem</dt><dd>${b.origem === 'admin' ? 'Criado no painel' : 'Área do cliente'}</dd></div>
        <div><dt>Enviado</dt><dd>${b.enviado_em ? dataHora(b.enviado_em) : '—'}</dd></div>
        <div><dt>Complexidade <span class="sub" style="display:inline">(interna)</span></dt><dd><span class="pill ${COMPLEX[d.estimativa.complexidade]}">${COMPLEX_TXT[d.estimativa.complexidade]}</span> <span class="num">${d.estimativa.pontos} pts</span></dd></div>
        <div><dt>Horas adicionais</dt><dd class="num">${num(d.estimativa.horas, 1)} h</dd></div>
        <div><dt>Cliente</dt><dd><a class="lnk" href="#/clientes/${esc(b.cliente_id)}">Abrir ficha</a></dd></div>
      </dl>
      <div class="acoes" style="margin-top:16px">${btn('ter', 'Duplicar', { attrs: 'id="duplicar"' })}${btn('ter', 'Copiar prompt para IA', { attrs: 'id="prompt"' })}${rascunho ? '' : btn('ter', 'Copiar consolidado', { attrs: 'id="consolidado2"' })}
        ${b.status === 'arquivado' ? btn('ter', 'Desarquivar', { attrs: 'id="desarquivar"' }) : btn('ter', 'Arquivar', { attrs: 'id="arquivar"' })}${btn('ter', 'Mover para a lixeira', { attrs: 'id="excluir"', cls: 'btn-perigo' })}</div>
      <p class="nota">A complexidade é só uma referência interna e nunca aprova nada automaticamente.</p>
    </div></section>
    <div class="rev-grade">${d.etapas.map(e => `<section class="bloco rev-bloco"><h2>${esc(e.nome)}</h2><div class="bloco-corpo"><dl class="rev-lista">${e.perguntas.map(q => `<div><dt>${esc(q.rotulo)}${q.visivel_cliente ? '' : ' <span class="tag-int" style="font-size:10px;color:var(--at)">INTERNA</span>'}</dt><dd>${q.tipo === 'anexo' ? anexoLink(q) : formatar(q, q.valor, d.anexos)}</dd></div>`).join('') || '<div><dd class="vazio">Sem perguntas.</dd></div>'}</dl></div></section>`).join('')}</div>
    ${d.outras.length ? `<section class="bloco" style="margin-top:22px"><h2>Respostas preservadas fora das etapas atuais</h2><div class="bloco-corpo"><p class="nota" style="margin:0 0 10px">Respostas de serviços retirados ou de perguntas que mudaram. Nada é apagado.</p><dl class="rev-lista">${d.outras.map(o => `<div><dt>${esc(o.rotulo)}</dt><dd>${esc(Array.isArray(o.valor) ? o.valor.join(', ') : o.valor)}</dd></div>`).join('')}</dl></div></section>` : ''}
    ${d.calculos.length ? `<section class="bloco" style="margin-top:22px"><h2>Cálculos deste briefing</h2><div class="tab-rol"><table class="tab"><tbody>${d.calculos.map(k => `<tr><td>${esc(k.titulo || 'Cálculo')}</td><td class="num">${brl(k.resultado?.final)}</td><td class="num esconde-cel">${brl(k.resultado?.porHora)}/h</td><td class="num">${quando(k.criado_em)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}` });
  $('#status', p).addEventListener('change', async e => { try { await api('PUT', `/admin/briefings/${id}/status`, { status: e.target.value }); aviso('Situação atualizada.'); briefing(id); } catch (er) { aviso(er.message, 'erro'); } });
  const consol = async () => copiar((await api('GET', `/admin/briefings/${id}/consolidado`)).markdown, 'Briefing consolidado copiado.');
  $('#consolidado', p)?.addEventListener('click', consol); $('#consolidado2', p)?.addEventListener('click', consol);
  $('#prompt', p).addEventListener('click', async () => {
    const m = (await api('GET', `/admin/briefings/${id}/consolidado`)).markdown;
    copiar(`Você é um especialista em projetos digitais e criação visual. Com base no briefing abaixo, escreva uma especificação técnica objetiva: escopo, páginas ou telas, funcionalidades, conteúdo necessário, riscos, perguntas em aberto e uma divisão em etapas. Não invente informações que não estejam no briefing.\n\n${m}`, 'Prompt copiado.');
  });
  $('#link', p)?.addEventListener('click', async () => { try { await mostrarLink(await api('POST', `/admin/briefings/${id}/link`, {}), 'Link para o cliente preencher', 'Envie ao cliente. Uso único, vale por 7 dias. Cada novo link substitui a necessidade do anterior.'); } catch (er) { aviso(er.message, 'erro'); } });
  $('#duplicar', p).addEventListener('click', async () => { if (!(await confirmar('Criar um novo briefing para o mesmo cliente, na versão atual do questionário, copiando as respostas que ainda existem?', 'Duplicar'))) return; const r = await api('POST', `/admin/briefings/${id}/duplicar`, {}); aviso(`Briefing duplicado (${r.copiadas} respostas copiadas).`); location.hash = `#/briefing/${r.id}`; });
  $('#arquivar', p)?.addEventListener('click', async () => { await api('PUT', `/admin/briefings/${id}/status`, { status: 'arquivado' }); aviso('Briefing arquivado.'); briefing(id); });
  $('#desarquivar', p)?.addEventListener('click', async () => { await api('PUT', `/admin/briefings/${id}/status`, { status: b.enviado_em ? 'enviado' : 'rascunho' }); aviso('Briefing desarquivado.'); briefing(id); });
  $('#excluir', p).addEventListener('click', async () => { if (await confirmar('Mover este briefing para a lixeira? Dá para restaurar em Configurações > Lixeira.', 'Mover para a lixeira', { perigo: true })) { await api('DELETE', `/admin/briefings/${id}`); aviso('Briefing movido para a lixeira.'); location.hash = lista('briefings'); } });
}
// Preenchimento pela administração, em nome do cliente (inclui perguntas internas). Salva sozinho.
async function preencher(id, etapaIni) {
  const d = await api('GET', `/admin/briefings/${id}/formulario`);
  if (d.briefing.status !== 'rascunho') { aviso('Este briefing já foi concluído.', 'erro'); location.hash = `#/briefing/${id}`; return; }
  const resp = d.respostas, etapas = montarEtapas(d.perguntas, d.briefing.categorias, d.categorias);
  let atual = Math.min(etapaIni ?? 0, etapas.length - 1), pend = {}, timer = null;
  const salvar = async () => {
    clearTimeout(timer); const lote = pend; pend = {};
    if (!Object.keys(lote).length) return;
    $('#salvo').textContent = 'Salvando…';
    try {
      const r = await api('PUT', `/admin/briefings/${id}/respostas`, { respostas: lote });
      $('#salvo').textContent = `Salvo às ${new Date(r.salvo_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      if (Object.keys(r.erros).length) mostrarErros($('#f-pre'), r.erros, false);
      marcarSujo(Object.keys(pend).length > 0);
    } catch (er) { Object.assign(pend, lote, pend); $('#salvo').textContent = 'Não foi possível salvar. Tentaremos de novo.'; aviso(er.message, 'erro'); timer = setTimeout(salvar, 5000); }
  };
  const render = () => {
    const et = etapas[atual], ult = atual === etapas.length - 1;
    const p = pagina('briefings', { trilha: [['Briefings', lista('briefings')], [d.briefing.empresa || d.briefing.cliente, `#/briefing/${id}`]], titulo: `Preencher · <em>${esc(et.nome)}</em>`,
      acoes: `<span class="interno largo-cel">Preenchendo em nome de ${esc(d.briefing.cliente)} · questionário v${d.briefing.versao}</span>`,
      conteudo: `<ol class="etapas" aria-label="Etapas" style="margin:0 0 8px">${etapas.map((e, i) => `<li class="${i < atual ? 'feita' : i === atual ? 'atual' : ''}" ${i === atual ? 'aria-current="step"' : ''}><button type="button" data-ir="${i}">${esc(e.nome)}</button></li>`).join('')}</ol>
        <p class="salvo" id="salvo" aria-live="polite">Salvamento automático ativo</p>
        <form class="brief" id="f-pre" novalidate>${grupos(et.perguntas)}
          <div class="rodape-acao"><span>${atual > 0 ? btn('ter', '← Etapa anterior', { attrs: `data-ir="${atual - 1}"` }) : btn('ter', 'Trocar serviços', { attrs: 'id="servicos"' })}</span>
            <div class="acoes">${btn('sec', 'Salvar e sair', { attrs: 'id="sair-pre"' })}${ult ? btn('pri', 'Concluir e enviar briefing', { submit: true }) : btn('pri', 'Próxima etapa', { submit: true })}</div></div></form>` });
    const f = $('#f-pre', p);
    ligarEtapa(f, et.perguntas, resp, { aoMudar: mud => { Object.assign(pend, mud); marcarSujo(true); $('#salvo').textContent = 'Alterações não salvas…';
      $$('.cond-wrap', f).forEach(w => { const q = et.perguntas.find(x => x.chave === w.dataset.chave); w.hidden = !avaliarCondicao(q.condicao, resp); });
      clearTimeout(timer); timer = setTimeout(salvar, 800); } });
    $$('[data-ir]', p).forEach(b => b.addEventListener('click', async () => { await salvar(); atual = Number(b.dataset.ir); render(); scrollTo(0, 0); }));
    $('#sair-pre', p).addEventListener('click', async () => { await salvar(); marcarSujo(false); location.hash = `#/briefing/${id}`; });
    $('#servicos', p)?.addEventListener('click', () => trocarServicos(d, () => preencher(id)));
    f.addEventListener('submit', async e => {
      e.preventDefault(); await salvar();
      const erros = {};
      for (const q of et.perguntas) if (q.tipo !== 'anexo' && avaliarCondicao(q.condicao, resp)) { const m = validarResposta(q, resp[q.chave], { exigir: true }); if (m) erros[q.chave] = m; }
      if (!ult) { if (Object.keys(erros).length) { mostrarErros(f, erros); return aviso('Há respostas obrigatórias pendentes. Você pode avançar e voltar depois.', 'erro'); } atual++; render(); scrollTo(0, 0); return; }
      if (!(await confirmar('Concluir e enviar o briefing? Ele passa para “Novo” na lista de briefings e as respostas ficam bloqueadas.', 'Concluir e enviar'))) return;
      try { await api('POST', `/admin/briefings/${id}/concluir`, {}); marcarSujo(false); aviso('Briefing concluído e enviado. Ele já aparece como “Novo”.'); location.hash = `#/briefing/${id}`; }
      catch (er) {
        aviso(er.message, 'erro');
        const k = Object.keys(er.campos || {})[0], i = etapas.findIndex(x => x.perguntas.some(q => q.chave === k));
        if (i >= 0) { atual = i; render(); mostrarErros($('#f-pre'), er.campos); }
      }
    });
  };
  const grupos = ps => {
    let secao = null, html = '';
    for (const q of ps) {
      if (q.secao && q.secao !== secao) { secao = q.secao; html += `<h2 class="secao">${esc(secao)}</h2>`; }
      html += `<div class="cond-wrap" data-chave="${esc(q.chave)}" ${avaliarCondicao(q.condicao, resp) ? '' : 'hidden'}>${campo(q, resp[q.chave], [], { semAnexo: 'Anexos são enviados pelo próprio cliente (e dependem do armazenamento de arquivos).' })}</div>`;
    }
    return html;
  };
  render();
}
async function trocarServicos(d, depois) {
  const cat = await catalogo();
  const v = await dialogo(`<h2>Serviços do briefing</h2><div class="chips">${cat.categorias.map(c => `<label class="chip"><input type="checkbox" name="ts" value="${esc(c.slug)}" ${d.briefing.categorias.includes(c.slug) ? 'checked' : ''}><span>${esc(c.nome)}</span></label>`).join('')}</div>
    <p class="nota">Respostas de serviços retirados continuam guardadas.</p><div class="dialogo-acoes"><button class="btn btn-ter" value="nao">Cancelar</button><button class="btn btn-pri" value="sim"><span>Salvar serviços</span></button></div>`, {
    aoAbrir: dl => dl.addEventListener('close', () => { dl.dataset.sel = JSON.stringify($$('input[name=ts]:checked', dl).map(i => i.value)); }, { once: true }) });
  if (v !== 'sim') return;
  const sel = JSON.parse($$('dialog').pop()?.dataset.sel || 'null');
  try { await api('PUT', `/admin/briefings/${d.briefing.id}/servicos`, { categorias: sel || [] }); aviso('Serviços atualizados.'); depois(); } catch (er) { aviso(er.message, 'erro'); }
}

/* ---------- Banco de perguntas ---------- */
const condTexto = (cond, todas) => {
  if (!cond?.chave) return '';
  const alvo = todas.find(x => x.chave === cond.chave);
  const nome = alvo ? `“${alvo.rotulo}”` : cond.chave;
  const val = cond.valor === 'sim' ? 'Sim' : cond.valor === 'nao' ? 'Não' : cond.valor;
  return `Só aparece se ${nome} ${OPS[cond.op] || cond.op}${['preenchido', 'vazio'].includes(cond.op) ? '' : ` “${esc(val)}”`}.`;
};
async function perguntas(acao, pid) {
  const [d, cat] = await Promise.all([api('GET', '/admin/perguntas'), catalogo()]);
  if (acao === 'nova') return formPergunta(null, d.perguntas, cat);
  if (acao === 'editar') { const q = d.perguntas.find(x => x.id === pid); if (!q) { aviso('Pergunta não encontrada.', 'erro'); location.hash = '#/perguntas'; return; } return formPergunta(q, d.perguntas, cat); }
  lembrar('perguntas');
  const q = consulta(), filtro = q.get('cat') || 'geral', busca = (q.get('busca') || '').trim();
  const grupos = ['geral', ...cat.categorias.map(c => c.slug), 'final'];
  const prox = d.versoes.length ? d.versoes[0].numero + 1 : 1;
  const norm = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const visiveis = busca ? d.perguntas.filter(x => norm(x.rotulo + ' ' + x.chave + ' ' + (x.ajuda || '')).includes(norm(busca))) : d.perguntas.filter(x => x.categorias.includes(filtro));
  const p = pagina('perguntas', { trilha: [['Painel', '#/painel']], titulo: 'Banco de <em>perguntas</em>',
    acoes: btn('pri', 'Nova pergunta', { href: `#/perguntas/nova?cat=${filtro}`, icone: I.novo }) + btn('sec', `Publicar versão ${prox}`, { attrs: 'id="publicar"' }),
    conteudo: `${d.pendente ? `<p class="alerta at">Há alterações não publicadas. Novos briefings continuam na versão ${d.versoes[0]?.numero ?? '—'} até você publicar; briefings em andamento seguem na versão em que começaram.</p>` : `<p class="nota" style="margin:0 0 14px">Versão ${d.versoes[0]?.numero} publicada ${quando(d.versoes[0]?.publicada_em)}. Nenhuma alteração pendente.</p>`}
      <div class="barra-lista"><form class="busca" role="search" id="f-busca">${I.busca}<label class="sr" for="busca">Buscar perguntas</label><input id="busca" type="search" placeholder="Buscar em todas as perguntas" value="${esc(busca)}"></form></div>
      ${busca ? `<p class="nota" style="margin:0 0 12px">${visiveis.length} resultado(s) para “${esc(busca)}”. ${btn('ter', 'Limpar busca', { href: `#/perguntas?cat=${filtro}` })}</p>` : `<nav class="filtros" aria-label="Grupo">${grupos.map(g => `<a href="#/perguntas?cat=${g}" ${g === filtro ? 'aria-current="true"' : ''}>${esc(nomeCat(cat.categorias, g))} <small>${d.perguntas.filter(x => x.categorias.includes(g)).length}</small></a>`).join('')}</nav>`}
      ${busca ? '' : '<p class="nota" style="margin:0 0 10px">Arraste pela alça ou use as setas para mudar a ordem.</p>'}
      <ol class="perg-lista" id="plista">${visiveis.map((x, i) => `
        <li class="${x.ativa ? '' : 'inativa'}" data-id="${esc(x.id)}">
          <span class="pega" aria-hidden="true" ${busca ? 'style="visibility:hidden"' : ''}>${I.pega}</span>
          <div><a class="perg-rot" href="#/perguntas/editar/${esc(x.id)}">${esc(x.rotulo)}</a>
            <div class="tags">${x.obrigatoria ? '<span class="pill al">Obrigatória</span>' : '<span class="pill neutro">Opcional</span>'}<span class="pill plano">${TIPOS[x.tipo]}</span>
              ${x.categorias.length > 1 ? `<span class="pill plano" title="${servicos(cat.categorias, x.categorias)}">em ${x.categorias.length} grupos</span>` : ''}${x.visivel_cliente ? '' : '<span class="pill at">só interna</span>'}${x.ativa ? '' : '<span class="pill neutro">desativada</span>'}
              ${x.impacto_complexidade || x.impacto_horas ? `<span class="pill plano num">${x.impacto_complexidade} pts · ${pc(x.impacto_horas)} h</span>` : ''}</div>
            ${x.condicao ? `<p class="cond">${condTexto(x.condicao, d.perguntas)}</p>` : ''}</div>
          <div class="perg-acoes">${busca ? '' : `<button type="button" class="ico" data-mover="-1" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>${I.cima}</button><button type="button" class="ico" data-mover="1" aria-label="Descer" ${i === visiveis.length - 1 ? 'disabled' : ''}>${I.baixo}</button>`}
            <button type="button" class="ico" data-dup="${esc(x.id)}" aria-label="Duplicar" title="Duplicar">${I.duplicar}</button>
            <label class="alternar" title="${x.ativa ? 'Ativa' : 'Desativada'}"><input type="checkbox" data-ativa="${esc(x.id)}" ${x.ativa ? 'checked' : ''} aria-label="Ativa"><span class="trilho"></span></label></div>
        </li>`).join('') || '<li><span></span><span class="vazio">Nenhuma pergunta aqui.</span></li>'}</ol>
      <details class="avanc" style="margin-top:22px"><summary>Versões publicadas (${d.versoes.length})</summary><ul class="hist" style="margin-top:10px">${d.versoes.map(v => `<li><span>Versão ${v.numero}${v.nota ? ' · ' + esc(v.nota) : ''}</span><small>${dataHora(v.publicada_em)}</small></li>`).join('') || '<li>Nenhuma ainda.</li>'}</ul></details>` });
  let t; $('#busca', p).addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const v = $('#busca').value.trim(); location.hash = `#/perguntas?${new URLSearchParams({ cat: filtro, ...(v ? { busca: v } : {}) })}`; }, 500); });
  $('#f-busca', p).addEventListener('submit', e => { e.preventDefault(); location.hash = `#/perguntas?cat=${filtro}&busca=${encodeURIComponent($('#busca').value.trim())}`; });
  const reordenar = async ids => {
    const todas = d.perguntas.map(x => x.id), pos = todas.filter(x => ids.includes(x)).map(x => todas.indexOf(x)).sort((a, b) => a - b);
    pos.forEach((x, k) => { todas[x] = ids[k]; });
    try { await api('PUT', '/admin/perguntas-ordem', { ids: todas }); aviso('Ordem salva. Publique uma nova versão para valer nos próximos briefings.'); perguntas(); } catch (er) { aviso(er.message, 'erro'); }
  };
  $$('[data-mover]', p).forEach(b => b.addEventListener('click', () => {
    const ids = visiveis.map(x => x.id), i = ids.indexOf(b.closest('li').dataset.id), dir = Number(b.dataset.mover);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]]; reordenar(ids);
  }));
  // Arrastar para reordenar (mouse e toque).
  if (!busca) $$('.pega', p).forEach(h => h.addEventListener('pointerdown', e => {
    e.preventDefault();
    const li = h.closest('li'), ul = $('#plista'); li.classList.add('arrastando'); let alvo = null;
    const mover = ev => { const sob = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('#plista > li'); $$('#plista > li.alvo').forEach(x => x.classList.remove('alvo')); if (sob && sob !== li) { sob.classList.add('alvo'); alvo = sob; } else alvo = null; };
    const soltar = () => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); li.classList.remove('arrastando'); $$('#plista > li.alvo').forEach(x => x.classList.remove('alvo'));
      if (!alvo) return;
      const ids = $$('#plista > li', ul).map(x => x.dataset.id), de = ids.indexOf(li.dataset.id), para = ids.indexOf(alvo.dataset.id);
      ids.splice(para, 0, ids.splice(de, 1)[0]); reordenar(ids);
    };
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar);
  }));
  $$('[data-dup]', p).forEach(b => b.addEventListener('click', async () => { const r = await api('POST', `/admin/perguntas/${b.dataset.dup}/duplicar`, {}); aviso('Cópia criada (desativada). Revise e ative.'); location.hash = `#/perguntas/editar/${r.id}`; }));
  $$('[data-ativa]', p).forEach(c => c.addEventListener('change', async () => { try { await api('PUT', `/admin/perguntas/${c.dataset.ativa}/ativa`, { ativa: c.checked }); aviso(c.checked ? 'Pergunta ativada.' : 'Pergunta desativada. O histórico continua guardado.'); perguntas(); } catch (er) { aviso(er.message, 'erro'); } }));
  $('#publicar', p).addEventListener('click', async () => {
    const dif = await api('GET', '/admin/questionario/diferencas');
    const item = (cls, x, extra = '') => `<li class="${cls}">${esc(x.rotulo)}<small>${extra}</small></li>`;
    const nada = !dif.novas.length && !dif.alteradas.length && !dif.removidas.length;
    const v = await dialogo(`<h2>Publicar versão ${dif.proxima}</h2>
      <p>${nada ? 'Não há diferenças de conteúdo em relação à versão ' + dif.versao + ' (só ordem, se tanto).' : `Comparação com a versão ${dif.versao}:`}</p>
      ${dif.novas.length ? `<b>Novas (${dif.novas.length})</b><ul class="dif">${dif.novas.map(x => item('n', x)).join('')}</ul>` : ''}
      ${dif.alteradas.length ? `<b>Alteradas (${dif.alteradas.length})</b><ul class="dif">${dif.alteradas.map(x => item('a', x, 'Mudou: ' + x.campos.join(', '))).join('')}</ul>` : ''}
      ${dif.removidas.length ? `<b>Saem do questionário (${dif.removidas.length})</b><ul class="dif">${dif.removidas.map(x => item('r', x, 'desativada ou na lixeira')).join('')}</ul>` : ''}
      <div class="campo"><label for="nota-v">Nota da versão (opcional)</label><input id="nota-v" maxlength="300" placeholder="Ex.: nova pergunta sobre prazo"></div>
      <p class="nota">Novos briefings passam a usar esta versão. Briefings já iniciados continuam na versão em que começaram, com as respostas preservadas.</p>
      <div class="dialogo-acoes"><button class="btn btn-ter" value="nao">Cancelar</button><button class="btn btn-pri" value="sim"><span>Publicar versão ${dif.proxima}</span></button></div>`, { largo: true, aoAbrir: dl => dl.addEventListener('close', () => { dl.dataset.nota = $('#nota-v', dl).value; }, { once: true }) });
    if (v !== 'sim') return;
    const nota = $$('dialog').pop()?.dataset.nota || '';
    try { const r = await api('POST', '/admin/questionario/publicar', { nota }); aviso(`Versão ${r.numero} publicada.`); perguntas(); } catch (er) { aviso(er.message, 'erro'); }
  });
}
function formPergunta(q, todas, cat) {
  const grupos = [['geral', 'Geral (todos os briefings)'], ...cat.categorias.map(c => [c.slug, c.nome]), ['final', 'Anexos e observações']];
  const catIni = consulta().get('cat') || 'geral';
  const ops = (q?.opcoes || []).map(o => (typeof o === 'string' ? { valor: o, pontos: 0, horas: 0 } : { pontos: 0, horas: 0, ...o }));
  const comPesos = ops.some(o => o.pontos || o.horas);
  const outras = todas.filter(x => x.id !== q?.id);
  const p = pagina('perguntas', { trilha: [['Perguntas', lista('perguntas')]], titulo: q ? 'Editar <em>pergunta</em>' : 'Nova <em>pergunta</em>',
    conteudo: `<div class="editor"><form id="f-perg" class="brief" novalidate>
      <div class="grupo-f dois"><div class="tit"><span class="n">1</span>Pergunta</div>
        <div class="campo largo" data-campo="rotulo"><label for="p-rotulo">Texto da pergunta *</label><div class="entrada"><input id="p-rotulo" value="${esc(q?.rotulo ?? '')}" maxlength="300"></div></div>
        <div class="campo largo" data-campo="ajuda"><label for="p-ajuda">Explicação para o cliente (opcional)</label><div class="entrada"><input id="p-ajuda" value="${esc(q?.ajuda ?? '')}" maxlength="500"></div><p class="ajuda">Aparece em letra menor, logo abaixo da pergunta, para orientar o cliente.</p></div>
        <div class="campo" data-campo="tipo"><label for="p-tipo">Tipo de resposta</label><select id="p-tipo">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}" ${(q?.tipo || 'texto') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="campo"><span class="rot">Resposta</span><label class="alternar" style="min-height:44px"><input type="checkbox" id="p-obrig" ${q?.obrigatoria ? 'checked' : ''}><span class="trilho"></span><span id="t-obrig">${q?.obrigatoria ? 'Obrigatória' : 'Opcional'}</span></label></div>
      </div>
      <div class="grupo-f dois" id="box-opcoes" data-campo="opcoes"><div class="tit"><span class="n">2</span>Alternativas <small><label class="alternar"><input type="checkbox" id="p-pesos" ${comPesos ? 'checked' : ''}><span class="trilho"></span><span>Pesos internos</span></label></small></div>
        <div class="largo ${comPesos ? 'com-pesos' : ''}" id="opc-wrap"><div class="opc-lista" id="opc-lista"></div>
          <p class="ajuda" id="ajuda-pesos" ${comPesos ? '' : 'hidden'} style="margin-top:8px">Pontos de complexidade e horas extras por alternativa. Uso interno: o cliente vê só o texto.</p>
          <div style="margin-top:10px">${btn('ter', '+ Adicionar alternativa', { attrs: 'id="add-opc"' })}</div></div>
      </div>
      <div class="grupo-f dois"><div class="tit"><span class="n">3</span>Onde aparece *</div>
        <fieldset class="campo largo" data-campo="categorias"><legend class="sr">Grupos</legend><div class="chips">${grupos.map(([s, n]) => `<label class="chip"><input type="checkbox" name="cats" value="${s}" ${(q ? q.categorias.includes(s) : s === catIni) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>
          <p class="ajuda">Marque vários grupos para usar a mesma pergunta em serviços diferentes: ela aparece uma vez só no briefing.</p></fieldset>
      </div>
      <div class="grupo-f dois" data-campo="condicao"><div class="tit"><span class="n">4</span>Quando mostrar</div>
        <div class="campo largo"><label for="p-quando">Mostrar esta pergunta</label><select id="p-quando"><option value="">Sempre</option><option value="se" ${q?.condicao?.chave ? 'selected' : ''}>Somente quando outra resposta…</option></select></div>
        <div class="largo cond-linha" id="cond" ${q?.condicao?.chave ? '' : 'hidden'}>
          <select id="p-cchave" aria-label="Pergunta">${outras.map(x => `<option value="${esc(x.chave)}" ${q?.condicao?.chave === x.chave ? 'selected' : ''}>${esc(x.rotulo)}</option>`).join('')}</select>
          <select id="p-cop" aria-label="Condição">${Object.entries(OPS).map(([k, n]) => `<option value="${k}" ${q?.condicao?.op === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <span id="cval-wrap"></span></div>
        <p class="ajuda largo" id="cond-txt"></p>
      </div>
      <details class="avanc grupo-f" style="display:block"><summary>Avançado: identificador, ordem, visibilidade e estimativas</summary>
        <div class="sub-grade">
          <div class="campo" data-campo="chave"><label for="p-chave">Identificador técnico</label><div class="entrada"><input id="p-chave" value="${esc(q?.chave ?? '')}" placeholder="gerado automaticamente"></div><p class="ajuda">${q ? 'Mudar o identificador afasta as respostas antigas desta pergunta.' : 'Deixe em branco: é criado a partir do texto.'}</p></div>
          <div class="campo" data-campo="secao"><label for="p-secao">Seção (título acima)</label><div class="entrada"><input id="p-secao" value="${esc(q?.secao ?? '')}"></div></div>
          <div class="campo" data-campo="ordem"><label for="p-ordem">Ordem</label><div class="entrada"><input id="p-ordem" inputmode="numeric" value="${q?.ordem ?? (Math.max(0, ...todas.map(x => x.ordem)) + 10)}"></div></div>
          <div class="campo" data-campo="impacto_complexidade"><label for="p-imp">Pontos de complexidade</label><div class="entrada"><input id="p-imp" inputmode="numeric" value="${q?.impacto_complexidade ?? 0}"><span class="suf">pts</span></div></div>
          <div class="campo" data-campo="impacto_horas"><label for="p-horas">Horas extras</label><div class="entrada"><input id="p-horas" inputmode="decimal" value="${pc(q?.impacto_horas ?? 0)}"><span class="suf">h</span></div></div>
          <div class="campo"><span class="rot">Visibilidade</span><label class="alternar" style="min-height:44px"><input type="checkbox" id="p-vis" ${q ? (q.visivel_cliente ? 'checked' : '') : 'checked'}><span class="trilho"></span><span>Visível ao cliente</span></label></div>
          <div class="campo"><span class="rot">Situação</span><label class="alternar" style="min-height:44px"><input type="checkbox" id="p-ativa" ${q ? (q.ativa ? 'checked' : '') : 'checked'}><span class="trilho"></span><span>Ativa</span></label></div>
        </div>
        <p class="ajuda" style="margin-top:12px">Pontos e horas entram na estimativa interna do briefing: pontos × valor da escala, × 1 quando “sim”, × número de itens marcados, ou × 1 quando respondida. Nunca aparecem para o cliente.</p>
      </details>
      <div class="rodape-acao"><span>${q ? btn('ter', 'Duplicar', { attrs: 'id="dup"' }) + btn('ter', 'Mover para a lixeira', { attrs: 'id="excluir"', cls: 'btn-perigo' }) : 'Depois de salvar, publique uma nova versão.'}</span>
        <div class="acoes">${btn('ter', 'Cancelar', { href: lista('perguntas') })}${btn('pri', 'Salvar pergunta', { submit: true })}</div></div>
    </form>
    <aside class="previa-cli" aria-live="polite"><span class="etiqueta">Como o cliente vê</span><div id="previa"></div></aside></div>` });
  const f = $('#f-perg', p); vigiar(f);
  const lista_ = $('#opc-lista');
  const linhaOpc = (o = { valor: '', pontos: 0, horas: 0 }) => `<div class="opc-linha"><input aria-label="Alternativa" value="${esc(o.valor)}" data-o="valor" placeholder="Texto da alternativa">
    <span class="opc-pesos"><input aria-label="Pontos" inputmode="numeric" value="${o.pontos || 0}" data-o="pontos" title="pontos"><input aria-label="Horas" inputmode="decimal" value="${pc(o.horas || 0)}" data-o="horas" title="horas"></span>
    <span class="btns"><button type="button" class="ico" data-o-mover="-1" aria-label="Subir">${I.cima}</button><button type="button" class="ico" data-o-mover="1" aria-label="Descer">${I.baixo}</button><button type="button" class="ico" data-o-rem aria-label="Remover">${I.x}</button></span></div>`;
  lista_.innerHTML = (ops.length ? ops : [{ valor: '' }, { valor: '' }]).map(linhaOpc).join('');
  const lerOpcoes = () => $$('.opc-linha', lista_).map(l => ({ valor: $('[data-o=valor]', l).value.trim(), pontos: lerNumero($('[data-o=pontos]', l).value) || 0, horas: lerNumero($('[data-o=horas]', l).value) || 0 })).filter(o => o.valor);
  const corpoPergunta = () => {
    const pesos = $('#p-pesos').checked;
    const opcoes = COM_OPCOES.includes($('#p-tipo').value) ? lerOpcoes().map(o => (pesos && (o.pontos || o.horas) ? o : o.valor)) : [];
    return { rotulo: $('#p-rotulo').value, chave: $('#p-chave').value.trim(), tipo: $('#p-tipo').value, categorias: $$('input[name=cats]:checked', f).map(i => i.value),
      secao: $('#p-secao').value, ordem: lerNumero($('#p-ordem').value) || 0, ajuda: $('#p-ajuda').value, opcoes,
      condicao: $('#p-quando').value === 'se' && $('#p-cchave').value ? { chave: $('#p-cchave').value, op: $('#p-cop').value, valor: $('#p-cval')?.value ?? '' } : null,
      obrigatoria: $('#p-obrig').checked, visivel_cliente: $('#p-vis').checked, ativa: $('#p-ativa').checked,
      impacto_complexidade: lerNumero($('#p-imp').value) || 0, impacto_horas: lerNumero($('#p-horas').value) || 0 };
  };
  const valorCond = () => {
    const alvo = todas.find(x => x.chave === $('#p-cchave').value), op = $('#p-cop').value, atual = $('#p-cval')?.value ?? q?.condicao?.valor ?? '';
    const sem = ['preenchido', 'vazio'].includes(op);
    const opcs = alvo?.tipo === 'sim_nao' ? [['sim', 'Sim'], ['nao', 'Não']] : (alvo?.opcoes || []).map(o => { const v = typeof o === 'string' ? o : o.valor; return [v, v]; });
    $('#cval-wrap').innerHTML = sem ? '' : opcs.length ? `<select id="p-cval" aria-label="Valor">${opcs.map(([v, n]) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : `<input id="p-cval" aria-label="Valor" value="${esc(atual)}" placeholder="valor" style="width:100%;background:var(--g1);border:1px solid rgba(245,243,238,.18);border-radius:8px;padding:11px 12px">`;
  };
  const atualizar = () => {
    const b = corpoPergunta();
    $('#box-opcoes').hidden = !COM_OPCOES.includes(b.tipo);
    $('#t-obrig').textContent = b.obrigatoria ? 'Obrigatória' : 'Opcional';
    $('#cond').hidden = $('#p-quando').value !== 'se';
    $('#cond-txt').textContent = b.condicao ? condTexto(b.condicao, todas).replace(/&[a-z#0-9]+;/g, m => ({ '&quot;': '"', '&amp;': '&', '&#39;': "'" }[m] || m)) : 'Aparece sempre que o grupo for escolhido.';
    $('#previa').innerHTML = b.rotulo.trim() ? campo({ ...b, chave: 'previa', opcoes: b.opcoes.length ? b.opcoes : ['Alternativa 1', 'Alternativa 2'] }, null, [], { prefixo: 'pv', semAnexo: 'O cliente escolhe arquivos aqui (PDF, JPG, PNG, WEBP ou DOCX).' })
      + (b.visivel_cliente ? '' : '<p class="nota">Pergunta só interna: o cliente não vê.</p>') : '<p class="vazio">Escreva a pergunta para ver a prévia.</p>';
  };
  valorCond();
  f.addEventListener('input', atualizar); f.addEventListener('change', e => { if (['p-cchave', 'p-cop'].includes(e.target.id)) valorCond(); atualizar(); });
  $('#p-pesos').addEventListener('change', e => { $('#opc-wrap').classList.toggle('com-pesos', e.target.checked); $('#ajuda-pesos').hidden = !e.target.checked; });
  $('#add-opc').addEventListener('click', () => { lista_.insertAdjacentHTML('beforeend', linhaOpc()); $$('[data-o=valor]', lista_).pop().focus(); marcarSujo(true); });
  lista_.addEventListener('click', e => {
    const l = e.target.closest('.opc-linha'); if (!l) return;
    if (e.target.closest('[data-o-rem]')) { if ($$('.opc-linha', lista_).length > 1) l.remove(); else $('[data-o=valor]', l).value = ''; }
    const m = e.target.closest('[data-o-mover]');
    if (m) { const dir = Number(m.dataset.oMover); if (dir < 0 && l.previousElementSibling) l.previousElementSibling.before(l); if (dir > 0 && l.nextElementSibling) l.nextElementSibling.after(l); }
    marcarSujo(true); atualizar();
  });
  atualizar();
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const body = corpoPergunta();
    try {
      const r = q ? await api('PUT', `/admin/perguntas/${q.id}`, body) : await api('POST', '/admin/perguntas', body);
      // Só confirma depois que o servidor devolve a pergunta relida do banco com o mesmo conteúdo.
      const g = r?.pergunta;
      if (!g || (g.ajuda ?? '') !== body.ajuda.trim() || g.rotulo !== body.rotulo.trim()) throw new Error('Não foi possível confirmar a gravação. Nada foi alterado; tente de novo.');
      marcarSujo(false); aviso('Pergunta salva. Publique uma nova versão para valer nos próximos briefings.'); location.hash = lista('perguntas', `#/perguntas?cat=${body.categorias[0]}`);
    } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  $('#dup', p)?.addEventListener('click', async () => { const r = await api('POST', `/admin/perguntas/${q.id}/duplicar`, {}); marcarSujo(false); aviso('Cópia criada (desativada).'); location.hash = `#/perguntas/editar/${r.id}`; });
  $('#excluir', p)?.addEventListener('click', async () => { if (await confirmar('Mover a pergunta para a lixeira? Briefings já iniciados não mudam. Para só tirar do questionário, prefira desativar.', 'Mover para a lixeira', { perigo: true })) { await api('DELETE', `/admin/perguntas/${q.id}`); marcarSujo(false); location.hash = lista('perguntas'); } });
}

/* ---------- Catálogo e preços ---------- */
const numOuVazio = v => (String(v).trim() === '' ? null : lerNumero(v));
async function catalogoTela() {
  const d = await catalogo(true);
  const selSt = (v, id) => `<select id="${id}" aria-label="Status">${Object.entries(STATUS_CAT).map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const inp = (v, id, rot, modo = 'decimal') => `<input id="${id}" aria-label="${rot}" inputmode="${modo}" value="${v == null ? '' : pc(v)}">`;
  const p = pagina('catalogo', { trilha: [['Painel', '#/painel']], titulo: 'Catálogo e <em>preços</em>', acoes: btn('pri', 'Novo item', { attrs: 'id="novo-item"', icone: I.novo }) + `<span class="interno">Preços internos · não aparecem para o cliente</span>`,
    conteudo: `<section class="bloco" style="margin-bottom:22px"><h2>Serviços oferecidos ao cliente</h2><div class="tab-rol"><table class="tab tab-edit"><thead><tr><th scope="col">Serviço</th><th scope="col">Descrição</th><th scope="col">Status</th><th scope="col">Visível</th><th scope="col"><span class="sr">Salvar</span></th></tr></thead><tbody>
      ${d.categorias.map(c => `<tr><td><input id="cn-${esc(c.id)}" aria-label="Nome" value="${esc(c.nome)}"></td><td><input id="cd-${esc(c.id)}" aria-label="Descrição" value="${esc(c.descricao || '')}" style="min-width:220px"></td><td>${selSt(c.status, 'cs-' + c.id)}</td>
        <td><label class="alternar"><input type="checkbox" id="cv-${esc(c.id)}" aria-label="Visível ao cliente" ${c.visivel_cliente ? 'checked' : ''}><span class="trilho"></span></label></td><td>${btn('ter', 'Salvar', { attrs: `data-salvar-cat="${esc(c.id)}"` })}</td></tr>`).join('')}
      </tbody></table></div><div class="bloco-corpo" style="padding-top:0"><p class="nota">Só serviços disponíveis e visíveis aparecem na área do cliente.</p></div></section>
    <section class="bloco"><h2>Itens e preços de referência</h2><div class="tab-rol"><table class="tab tab-edit"><thead><tr><th scope="col">Item</th><th scope="col">Serviço</th><th scope="col">Status</th><th scope="col" class="num">Lançamento (R$)</th><th scope="col" class="num">Futuro (R$)</th><th scope="col" class="num">Horas</th><th scope="col" class="num">R$/h bruto</th><th scope="col"><span class="sr">Ações</span></th></tr></thead><tbody>
      ${d.itens.map(i => `<tr><td><input id="in-${esc(i.id)}" aria-label="Nome" value="${esc(i.nome)}" style="min-width:220px"></td>
        <td><select id="ic-${esc(i.id)}" aria-label="Serviço">${d.categorias.map(c => `<option value="${esc(c.id)}" ${c.id === i.categoria_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></td>
        <td>${selSt(i.status, 'is-' + i.id)}</td><td>${inp(i.preco_lancamento, 'ipl-' + i.id, 'Preço de lançamento')}</td><td>${inp(i.preco_futuro, 'ipf-' + i.id, 'Preço futuro')}</td><td>${inp(i.horas_estimadas, 'ih-' + i.id, 'Horas')}</td>
        <td class="num">${i.preco_lancamento && i.horas_estimadas ? brl(i.preco_lancamento / i.horas_estimadas) : '—'}</td>
        <td><div class="acoes-linha">${btn('ter', 'Salvar', { attrs: `data-salvar-item="${esc(i.id)}"` })}${btn('ter', 'Calcular', { href: `#/calculadora/item/${esc(i.id)}` })}<button class="ico" data-excluir-item="${esc(i.id)}" aria-label="Mover ${esc(i.nome)} para a lixeira">${I.lixeira}</button></div></td></tr>`).join('')}
      </tbody></table></div></section>` });
  const lerItem = id => ({ nome: $(`#in-${id}`).value, categoria_id: $(`#ic-${id}`).value, status: $(`#is-${id}`).value, preco_lancamento: numOuVazio($(`#ipl-${id}`).value),
    preco_futuro: numOuVazio($(`#ipf-${id}`).value), horas_estimadas: numOuVazio($(`#ih-${id}`).value), ordem: d.itens.find(x => x.id === id)?.ordem ?? 999 });
  p.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.salvarCat) { const id = b.dataset.salvarCat; await api('PUT', `/admin/categorias/${id}`, { nome: $(`#cn-${id}`).value, descricao: $(`#cd-${id}`).value, status: $(`#cs-${id}`).value, visivel_cliente: $(`#cv-${id}`).checked, ordem: d.categorias.find(c => c.id === id).ordem }); aviso('Serviço salvo.'); catalogoTela(); }
      if (b.dataset.salvarItem) { await api('PUT', `/admin/itens/${b.dataset.salvarItem}`, lerItem(b.dataset.salvarItem)); aviso('Item salvo.'); catalogoTela(); }
      if (b.dataset.excluirItem && await confirmar('Mover o item para a lixeira? Dá para restaurar em Configurações > Lixeira.', 'Mover para a lixeira', { perigo: true })) { await api('DELETE', `/admin/itens_catalogo/${b.dataset.excluirItem}`); aviso('Item movido para a lixeira.'); catalogoTela(); }
      if (b.id === 'novo-item') { await api('POST', '/admin/itens', { nome: 'Novo item', status: 'futuro', categoria_id: d.categorias[0]?.id, ordem: 999 }); aviso('Item criado no fim da lista, como “Futuro”.'); catalogoTela(); }
    } catch (er) { aviso(er.message, 'erro'); }
  });
}

/* ---------- Calculadora (mesmas fórmulas do servidor) ---------- */
async function calculadora(origem, oid) {
  const [cf, cat, hist] = await Promise.all([api('GET', '/admin/configuracoes'), catalogo(), api('GET', '/admin/calculos')]);
  const itens = cat.itens;
  const item = origem === 'item' ? itens.find(i => i.id === oid) : null;
  const ctx = origem === 'briefing' ? await api('GET', `/admin/briefings/${oid}`) : null;
  let modo = 'cobrar', ultimoFinal = 0;
  const horasIni = (item?.horas_estimadas || 20) + (ctx?.estimativa.horas || 0);
  const cmp = (id, rot, val, pre, suf, ajuda, cls = '', extra = '') => `<div class="campo ${cls}" data-campo="${id}"><label for="c-${id}">${rot}</label><div class="entrada">${pre ? `<span>${pre}</span>` : ''}<input id="c-${id}" inputmode="decimal" value="${val}" ${extra}>${suf ? `<span class="suf">${suf}</span>` : ''}</div>${ajuda ? `<p class="ajuda">${ajuda}</p>` : ''}</div>`;
  const p = pagina('calculadora', { trilha: ctx ? [['Briefings', lista('briefings')], [ctx.briefing.empresa || ctx.briefing.cliente, `#/briefing/${oid}`]] : [['Painel', '#/painel']], titulo: 'Quanto <em>cobrar</em>',
    acoes: `<span class="interno">Interno · não aparece para o cliente</span><div class="abas" role="tablist" aria-label="Modo"><button type="button" role="tab" aria-selected="true" data-modo="cobrar">Quanto cobrar</button><button type="button" role="tab" aria-selected="false" data-modo="avaliar">Avaliar proposta</button></div>`,
    conteudo: `${ctx ? `<p class="alerta info">Briefing de ${esc(ctx.briefing.cliente)}: complexidade ${COMPLEX_TXT[ctx.estimativa.complexidade]}, ${num(ctx.estimativa.horas, 1)} h adicionais já somadas às horas.</p>` : ''}
    <div class="calc">
      <form class="form" id="f-calc" novalidate>
        <div class="grupo-f"><div class="tit"><span class="n">1</span>Trabalho <small id="ref-cat"></small></div>
          <div class="campo dois"><label for="c-item">Serviço do catálogo</label><select id="c-item"><option value="">Sem item (avulso)</option>${itens.map(i => `<option value="${esc(i.id)}" ${i.id === item?.id ? 'selected' : ''}>${esc(i.nome)}${i.horas_estimadas ? ` · ${pc(i.horas_estimadas)} h` : ''}${i.preco_lancamento != null ? ` · ref. ${brl(i.preco_lancamento)}` : ''}</option>`).join('')}</select></div>
          ${cmp('horas', 'Horas estimadas', pc(horasIni), '', 'h', 'Vem do catálogo; ajuste se precisar.')}
          ${cmp('meta', 'Meta por hora', brlSem(cf.meta_hora), 'R$', '', 'Quanto você quer ganhar por hora líquida.')}
          ${cmp('diretos', 'Custos diretos', '0,00', 'R$', '', 'Fontes, imagens, plugins deste projeto.')}
          ${cmp('rateio', 'Rateio de custos fixos', brlSem(cf.rateio_fixo), 'R$', '', 'Parte das despesas mensais.')}
          ${cmp('proposto', 'Preço proposto ao cliente', '', 'R$', '', 'O preço que você pensa em cobrar. A calculadora diz se ele cobre sua meta.', 'largo')}
        </div>
        <div class="grupo-f"><div class="tit"><span class="n">2</span>Condições de pagamento</div>
          ${cmp('desc', 'Desconto', pc(cf.desconto), '', '%')}
          ${cmp('entrada', 'Entrada', pc(cf.entrada_percentual), '', '%')}
          <div class="campo" data-campo="parcelas"><label for="c-parcelas">Saldo em</label><select id="c-parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === cf.parcelas_saldo ? 'selected' : ''}>${i + 1}× ${i ? 'parcelas' : 'parcela'}</option>`).join('')}</select></div>
          <details class="avanc"><summary>Impostos, reserva e arredondamento</summary>
            <div class="sub-grade">${cmp('taxa', 'Impostos', pc(cf.taxa_tributaria), '', '%')}${cmp('imprev', 'Reserva p/ imprevistos', pc(cf.reserva_imprevistos), '', '%')}${cmp('arred', 'Arredondar para', pc(cf.arredondamento), 'R$', '')}</div>
            <p class="ajuda" style="margin-top:10px">Padrões vindos de Configurações. Mudar aqui vale só para este cálculo.</p></details>
        </div>
      </form>
      <aside class="resultado entra entra-3" aria-live="polite"><div id="res"></div>
        <div class="campo" style="margin-top:16px"><label for="c-titulo">Nome do cálculo</label><div class="entrada"><input id="c-titulo" value="${esc(ctx ? 'Briefing ' + (ctx.briefing.empresa || ctx.briefing.cliente) : item ? item.nome : '')}"></div></div>
        <div class="res-acoes">${btn('pri', ctx ? 'Guardar no briefing' : 'Salvar cálculo', { attrs: 'id="salvar"' })}${btn('sec', 'Copiar resumo', { attrs: 'id="copiar"', icone: I.copiar })}</div>
        <p class="nota">Reserva de imprevistos não é lucro. Alíquota provisória: valide com o contador.</p></aside>
    </div>
    <section class="bloco" style="margin-top:26px"><h2>Cálculos salvos</h2>${hist.length ? `<div class="tab-rol"><table class="tab"><thead><tr><th scope="col">Nome</th><th scope="col" class="num">Final</th><th scope="col" class="num esconde-cel">R$/h</th><th scope="col">Viabilidade</th><th scope="col" class="esconde-cel">Data</th></tr></thead><tbody>
      ${hist.map(h => `<tr><td>${esc(h.titulo || h.item || 'Cálculo')}</td><td class="num">${brl(h.resultado.final)}</td><td class="num esconde-cel">${brl(h.resultado.porHora)}</td><td><span class="pill ${{ viavel: 'ok', atencao: 'at', inviavel: 'al' }[h.resultado.viabilidade]}">${{ viavel: 'Cobre a meta', atencao: 'Abaixo da meta', inviavel: 'Não se paga' }[h.resultado.viabilidade]}</span></td><td class="esconde-cel">${quando(h.criado_em)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="bloco-corpo"><p class="vazio-bloco">Nenhum cálculo salvo.</p></div>'}</section>` });
  posicionarAbas($('.abas', p));
  const f = $('#f-calc', p);
  const ler = () => { const g = k => lerNumero($('#c-' + k).value); const pr = $('#c-proposto').value.trim();
    return { modo, horas: g('horas'), meta: g('meta'), diretos: g('diretos') || 0, rateio: g('rateio') || 0, taxa: g('taxa'), imprev: g('imprev'), desc: g('desc') || 0, entrada: g('entrada'), parcelas: Number($('#c-parcelas').value), arred: g('arred'), proposto: modo === 'avaliar' ? (pr === '' ? null : lerNumero(pr)) : null }; };
  let resultado = null;
  const render = () => {
    const e = ler(), er = validarCalculo(e), it = itens.find(i => i.id === $('#c-item').value);
    $('#ref-cat').textContent = it ? `${STATUS_CAT[it.status]} · ref. ${it.preco_lancamento != null ? brl(it.preco_lancamento) : 'sem preço'}` : 'Cálculo avulso';
    $('[data-campo=proposto]', f).hidden = modo !== 'avaliar';
    mostrarErros(f, er, false);
    const res = $('#res');
    if (Object.keys(er).length) { resultado = null; res.innerHTML = `<span class="etiqueta">Resultado</span><p class="leg" style="margin-top:12px">Corrija os campos destacados${modo === 'avaliar' ? ' e informe o preço proposto' : ''} para ver o cálculo.</p>`; return null; }
    const r = calcular(e); resultado = { e, r };
    const V = { viavel: ['ok', 'Cobre sua meta'], atencao: ['at', 'Abaixo da meta'], inviavel: ['al', 'Não se paga'] }[r.viabilidade];
    const max = Math.max(e.meta * 1.6, r.porHora * 1.05, 1), pct = Math.max(0, Math.min(100, r.porHora / max * 100)), metaPct = e.meta / max * 100;
    res.innerHTML = `<div class="topo"><span class="etiqueta">${modo === 'cobrar' ? 'Preço sugerido' : 'Preço avaliado'}</span><span class="pill ${V[0]}">${V[1]}</span></div>
      <p class="valor num"><small>R$</small><span id="v-final">${brlSem(ultimoFinal)}</span></p>
      <p class="leg">Você recebe <b class="num">${brl(r.porHora)}</b> por hora líquida, para uma meta de <span class="num">${brl(e.meta)}</span>.</p>
      <div class="medidor" aria-hidden="true"><div class="barra"><i style="width:${pct}%"></i><b style="left:${metaPct}%"></b></div><div class="eixo num"><span>R$ 0/h</span><span>meta ${brl(e.meta)}/h</span></div></div>
      ${r.abaixoMinimo ? `<p class="res-alerta">Preço final abaixo do mínimo para a meta (${brl(r.minimo)}).</p>` : ''}
      ${it?.preco_lancamento != null && modo === 'cobrar' && r.minimo > it.preco_lancamento ? `<p class="res-alerta">O mínimo calculado supera a referência do catálogo (${brl(it.preco_lancamento)}).</p>` : ''}
      <dl class="decomp num">
        <div><dt>Mínimo para a meta (com impostos)</dt><dd>${brl(r.minimo)}</dd></div>
        ${modo === 'cobrar' ? `<div><dt>+ Reserva de ${pc(e.imprev)}% p/ imprevistos</dt><dd>${brl(r.sugerido)}</dd></div><div><dt>Arredondado para múltiplo de ${brl(e.arred)}</dt><dd>${brl(r.comercial)}</dd></div>` : `<div><dt>Preço proposto</dt><dd>${brl(r.comercial)}</dd></div>`}
        ${r.desconto ? `<div><dt>− Desconto de ${pc(e.desc)}%</dt><dd>−${brl(r.desconto)}</dd></div>` : ''}
        <div class="forte"><dt>Preço final ao cliente</dt><dd>${brl(r.final)}</dd></div>
        <div><dt>− Impostos (${pc(e.taxa)}%)</dt><dd>−${brl(r.impostos)}</dd></div>
        <div><dt>− Custos diretos e rateio</dt><dd>−${brl(r.custos)}</dd></div>
        <div class="forte"><dt>Sobra para você</dt><dd>${brl(r.saldo)}</dd></div>
      </dl>
      <div class="parcelas"><span class="etiqueta">Pagamento</span><ol class="num">${r.parcelas.map((v, i) => `<li><span>${i === 0 ? `Entrada (${pc(e.entrada)}%)` : `Parcela ${i} de ${e.parcelas}`}</span><b>${brl(v)}</b></li>`).join('')}</ol></div>`;
    const el = $('#v-final'); el.dataset.atual = ultimoFinal; contar(el, r.final, 700, brlSem); ultimoFinal = r.final;
    const box = $('.resultado', p); box.classList.add('mudou'); clearTimeout(box.t); box.t = setTimeout(() => box.classList.remove('mudou'), 500);
    return e;
  };
  f.addEventListener('input', render); f.addEventListener('change', render);
  $$('[data-modo]', p).forEach(b => b.addEventListener('click', () => {
    modo = b.dataset.modo; $$('[data-modo]', p).forEach(x => x.setAttribute('aria-selected', String(x === b))); posicionarAbas($('.abas', p));
    $('.titulo', p).innerHTML = modo === 'avaliar' ? 'Avaliar <em>proposta</em>' : 'Quanto <em>cobrar</em>';
    const it = itens.find(i => i.id === $('#c-item').value);
    if (modo === 'avaliar' && !$('#c-proposto').value && it?.preco_lancamento) $('#c-proposto').value = brlSem(it.preco_lancamento);
    render();
  }));
  $('#c-item').addEventListener('change', () => {
    const it = itens.find(i => i.id === $('#c-item').value);
    if (it?.horas_estimadas) $('#c-horas').value = pc(it.horas_estimadas + (ctx?.estimativa.horas || 0));
    if (it?.preco_lancamento && modo === 'avaliar') $('#c-proposto').value = brlSem(it.preco_lancamento);
    if (it && !ctx) $('#c-titulo').value = it.nome;
    render();
  });
  $('#salvar', p).addEventListener('click', async () => {
    const e = render(); if (!e) return aviso('Corrija os campos antes de salvar.', 'erro');
    try { await api('POST', '/admin/calcular', { ...e, salvar: true, titulo: $('#c-titulo').value, item_id: $('#c-item').value || null, briefing_id: ctx ? oid : null }); aviso(ctx ? 'Cálculo guardado no briefing.' : 'Cálculo salvo.'); calculadora(origem, oid); }
    catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
  });
  $('#copiar', p).addEventListener('click', () => {
    if (!resultado) return aviso('Corrija os campos antes de copiar.', 'erro');
    const { e, r } = resultado;
    copiar([`${$('#c-titulo').value || 'Cálculo'} (${modo === 'cobrar' ? 'quanto cobrar' : 'avaliação de proposta'})`, `Preço final: ${brl(r.final)}`, `Horas: ${pc(e.horas)} h · meta ${brl(e.meta)}/h · efetivo ${brl(r.porHora)}/h`,
      `Impostos (${pc(e.taxa)}%): ${brl(r.impostos)} · custos: ${brl(r.custos)} · sobra: ${brl(r.saldo)}`, `Pagamento: ${r.parcelas.map((v, i) => (i === 0 ? 'entrada ' : `parcela ${i} `) + brl(v)).join(' · ')}`].join('\n'), 'Resumo copiado.');
  });
  render();
}

/* ---------- Configurações em abas ---------- */
const ABAS_CONF = [['comercial', 'Preferências comerciais'], ['sistema', 'Sistema'], ['seguranca', 'Conta e segurança'], ['notificacoes', 'Notificações'], ['backup', 'Backup e restauração'], ['lixeira', 'Lixeira'], ['historico', 'Histórico de alterações']];
async function configuracoes(aba = 'comercial') {
  if (!ABAS_CONF.some(a => a[0] === aba)) aba = 'comercial';
  const p = pagina('configuracoes', { trilha: [['Painel', '#/painel']], titulo: 'Configurações',
    conteudo: `<div class="abas" role="tablist" aria-label="Configurações" style="margin-bottom:20px">${ABAS_CONF.map(([k, n]) => `<a role="tab" href="#/configuracoes/${k}" aria-selected="${aba === k}">${n}</a>`).join('')}</div><div id="conf"><p class="carregando">Carregando…</p></div>` });
  const ab = $('.abas', p); posicionarAbas(ab); $('[aria-selected="true"]', ab)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  const alvo = $('#conf', p);
  await ({ comercial: confComercial, sistema: confSistema, seguranca: confSeguranca, notificacoes: confNotificacoes, backup: confBackup, lixeira: confLixeira, historico: confHistorico })[aba](alvo);
}
const cNum = (cf, k, rot, pre, suf, ajuda = '') => `<div class="campo" data-campo="${k}"><label for="s-${k}">${rot}</label><div class="entrada">${pre ? `<span>${pre}</span>` : ''}<input id="s-${k}" inputmode="decimal" value="${pc(cf[k] ?? '')}">${suf ? `<span class="suf">${suf}</span>` : ''}</div>${ajuda ? `<p class="ajuda">${ajuda}</p>` : ''}</div>`;
async function salvarConf(f, body, msg = 'Configurações salvas.') { try { await api('PUT', '/admin/configuracoes', body); marcarSujo(false); aviso(msg); } catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); } }
async function confComercial(alvo) {
  const cf = await api('GET', '/admin/configuracoes');
  alvo.innerHTML = `<form id="f-conf" class="brief" novalidate>
    <div class="grupo-f"><div class="tit"><span class="n">1</span>Padrões da calculadora <small>valem para novos cálculos</small></div>
      ${cNum(cf, 'meta_hora', 'Meta por hora', 'R$', '/h')}${cNum(cf, 'taxa_tributaria', 'Impostos (provisório)', '', '%')}${cNum(cf, 'reserva_imprevistos', 'Reserva de imprevistos', '', '%')}
      ${cNum(cf, 'rateio_fixo', 'Rateio fixo padrão', 'R$', '')}${cNum(cf, 'desconto', 'Desconto padrão', '', '%')}${cNum(cf, 'entrada_percentual', 'Entrada', '', '%')}
      ${cNum(cf, 'parcelas_saldo', 'Parcelas do saldo', '', '×')}${cNum(cf, 'arredondamento', 'Arredondar para', 'R$', '')}</div>
    <div class="grupo-f dois"><div class="tit"><span class="n">2</span>Complexidade do briefing <small>pontos internos</small></div>
      <div class="campo" data-campo="complexidade_limites"><label for="s-media">Média a partir de</label><div class="entrada"><input id="s-media" inputmode="numeric" value="${cf.complexidade_limites.media}"><span class="suf">pts</span></div></div>
      <div class="campo"><label for="s-alta">Alta a partir de</label><div class="entrada"><input id="s-alta" inputmode="numeric" value="${cf.complexidade_limites.alta}"><span class="suf">pts</span></div></div></div>
    <div class="rodape-acao"><span>Os valores comerciais aprovados não mudam sem você salvar aqui.</span>${btn('pri', 'Salvar preferências', { submit: true })}</div></form>`;
  const f = $('#f-conf', alvo); vigiar(f);
  f.addEventListener('submit', e => { e.preventDefault(); const g = k => lerNumero($('#s-' + k).value);
    salvarConf(f, { meta_hora: g('meta_hora'), taxa_tributaria: g('taxa_tributaria'), reserva_imprevistos: g('reserva_imprevistos'), rateio_fixo: g('rateio_fixo'), desconto: g('desconto'), entrada_percentual: g('entrada_percentual'), parcelas_saldo: g('parcelas_saldo'), arredondamento: g('arredondamento'),
      complexidade_limites: { media: lerNumero($('#s-media').value), alta: lerNumero($('#s-alta').value) } }); });
}
async function confSistema(alvo) {
  const [cf, s] = await Promise.all([api('GET', '/admin/configuracoes'), api('GET', '/admin/sistema')]);
  const est = (ok, sim, nao) => `<span class="pill ${ok ? 'ok' : 'at'}">${ok ? sim : nao}</span>`;
  alvo.innerHTML = `<div class="grade">
    <form id="f-sis" class="brief" novalidate><div class="grupo-f dois"><div class="tit"><span class="n">1</span>Anexos e privacidade</div>
      ${cNum(cf, 'anexo_max_mb', 'Tamanho máximo por arquivo', '', 'MB')}${cNum(cf, 'anexo_max_arquivos', 'Arquivos por briefing', '', 'máx.')}
      <div class="campo largo" data-campo="lgpd_versao"><label for="s-lgpd">Versão da política de privacidade</label><div class="entrada"><input id="s-lgpd" value="${esc(cf.lgpd_versao)}"></div><p class="ajuda">Registrada junto com cada consentimento.</p></div></div>
      <div class="rodape-acao"><span></span>${btn('pri', 'Salvar', { submit: true })}</div></form>
    <section class="bloco"><h2>Serviços e ambiente</h2><div class="bloco-corpo"><dl class="ficha" style="grid-template-columns:1fr">
      <div><dt>Ambiente</dt><dd>${s.ambiente === 'teste' ? '<span class="pill at">Testes</span>' : '<span class="pill ok">Produção</span>'} · ${esc(s.versao)}</dd></div>
      <div><dt>Armazenamento de arquivos e backup na nuvem (R2)</dt><dd>${est(s.r2, 'Ativo', 'Não ativado')}</dd></div>
      <div><dt>Envio de e-mail</dt><dd>${est(s.email, 'Ativo', 'Não ativado')} <small class="sub">Sem ele, o código aparece na tela só no ambiente de testes.</small></dd></div>
      <div><dt>Cloudflare Access (camada extra no painel)</dt><dd>${est(s.access, 'Ativo', 'Opcional, não ativado')}</dd></div>
      <div><dt>Verificação anti-robô (Turnstile)</dt><dd>${est(s.turnstile, 'Ativa', 'Opcional, não ativada')}</dd></div>
      <div><dt>Acesso de teste à área do cliente</dt><dd>${s.acesso_teste ? '<span class="pill at">Disponível (só ambiente de testes)</span>' : '<span class="pill ok">Desligado</span>'}</dd></div>
    </dl><p class="nota">Serviços pagos ou que pedem cartão só são ativados com a sua autorização.</p></div></section></div>`;
  const f = $('#f-sis', alvo); vigiar(f);
  f.addEventListener('submit', e => { e.preventDefault(); salvarConf(f, { anexo_max_mb: lerNumero($('#s-anexo_max_mb').value), anexo_max_arquivos: lerNumero($('#s-anexo_max_arquivos').value), lgpd_versao: $('#s-lgpd').value.trim() }); });
}
async function confSeguranca(alvo) {
  const [s, ses] = await Promise.all([api('GET', '/admin/sistema'), api('GET', '/admin/sessoes')]);
  const nav = a => /iPhone|iPad/.test(a) ? 'iPhone/iPad' : /Android/.test(a) ? 'Android' : /Mac OS/.test(a) ? 'Mac' : /Windows/.test(a) ? 'Windows' : 'Outro aparelho';
  alvo.innerHTML = `<div class="grade">
    <section class="bloco"><h2>Sessões ativas</h2><div class="bloco-corpo"><ul class="hist">${ses.map(x => `<li><span>${esc(nav(x.agente || ''))}${x.atual ? ' <span class="pill ok">esta sessão</span>' : ''}<small class="sub">Entrou ${dataHora(x.criado_em)} · expira ${dataHora(x.expira_em)}</small></span>${x.atual ? '' : `<button class="lnk-btn" data-encerrar="${esc(x.id)}">Encerrar</button>`}</li>`).join('')}</ul>
      ${ses.length > 1 ? `<div class="acoes" style="margin-top:12px">${btn('sec', 'Encerrar todas as outras', { attrs: 'id="outras"' })}</div>` : ''}
      <p class="nota">A sessão da administração dura 12 horas. Use “Sair” em aparelhos compartilhados.</p></div></section>
    <section class="bloco"><h2>Conta</h2><div class="bloco-corpo"><dl class="ficha" style="grid-template-columns:1fr">
      <div><dt>E-mail da administração</dt><dd>${esc(s.conta.email)}</dd></div>
      <div><dt>Como a conta é definida</dt><dd>Pelo e-mail cadastrado como segredo do ambiente na Cloudflare (fora dos arquivos públicos). Para trocar ou acrescentar alguém, altere esse segredo.</dd></div>
      <div><dt>Entrada</dt><dd>${s.email ? 'Código de 6 dígitos por e-mail.' : 'Chave de acesso do ambiente de testes (até ativar o e-mail).'}</dd></div>
      <div><dt>Proteções ativas</dt><dd>Limite de pedidos de código, bloqueio após 5 tentativas erradas, avisos de segurança no sino, sessões cifradas, proteção contra envio de outro site e isolamento entre clientes.</dd></div>
    </dl></div></section></div>`;
  $$('[data-encerrar]', alvo).forEach(b => b.addEventListener('click', async () => { await api('DELETE', `/admin/sessoes/${b.dataset.encerrar}`); aviso('Sessão encerrada.'); confSeguranca(alvo); }));
  $('#outras', alvo)?.addEventListener('click', async () => { const r = await api('POST', '/admin/sessoes/encerrar-outras', {}); aviso(`${r.encerradas} sessão(ões) encerrada(s).`); confSeguranca(alvo); });
}
async function confNotificacoes(alvo) {
  const cf = await api('GET', '/admin/configuracoes');
  const n = { novo_briefing: true, exclusao: true, backup: true, seguranca: true, ...(cf.notificacoes || {}) };
  const T = [['novo_briefing', 'Novo briefing enviado por cliente'], ['exclusao', 'Pedido de exclusão de dados (LGPD)'], ['backup', 'Falha ou conclusão de backup e restauração'], ['seguranca', 'Alertas de segurança (tentativas de acesso)']];
  alvo.innerHTML = `<form id="f-not" class="brief" novalidate><div class="grupo-f dois"><div class="tit"><span class="n">1</span>Avisar no painel quando…</div>
      ${T.map(([k, r]) => `<div class="largo"><label class="alternar"><input type="checkbox" data-not="${k}" ${n[k] ? 'checked' : ''}><span class="trilho"></span><span>${r}</span></label></div>`).join('')}
    </div>
    <div class="grupo-f dois"><div class="tit"><span class="n">2</span>E-mail</div><p class="largo nota" style="margin:0">Pronto no sistema, mas desligado até você autorizar o serviço de envio de e-mail (ponto 3). Até lá, os avisos ficam no sino do painel.</p></div>
    <div class="rodape-acao"><span>${btn('ter', 'Ver notificações', { href: '#/notificacoes' })}</span>${btn('pri', 'Salvar preferências', { submit: true })}</div></form>`;
  const f = $('#f-not', alvo); vigiar(f);
  f.addEventListener('submit', e => { e.preventDefault(); salvarConf(f, { notificacoes: Object.fromEntries($$('[data-not]', f).map(i => [i.dataset.not, i.checked])) }, 'Preferências de notificação salvas.'); });
}
const TIPO_BK = { download: 'Cópia baixada', nuvem: 'Backup na nuvem', automatico: 'Backup automático', preventivo: 'Cópia preventiva', restauracao: 'Restauração' };
async function confBackup(alvo) {
  const est = await api('GET', '/admin/backup/estado');
  const ult = est.ultimo_ok;
  alvo.innerHTML = `<div class="grade">
    <div class="coluna">
      <section class="bloco"><h2>Situação</h2><div class="bloco-corpo">
        <dl class="ficha"><div><dt>Último backup bem-sucedido</dt><dd>${ult ? `${dataHora(ult.criado_em)} <small class="sub">${TIPO_BK[ult.tipo]}</small>` : '<span class="txt-at">Nenhum ainda</span>'}</dd></div>
          <div><dt>Backup na nuvem (diário, 30 dias)</dt><dd>${est.r2 ? '<span class="pill ok">Ativo</span>' : '<span class="pill at">Aguardando ativação do R2</span>'}</dd></div></dl>
        <div class="acoes" style="margin-top:16px">${btn('pri', 'Baixar cópia agora', { attrs: 'id="bk-baixar"', icone: I.baixar })}${est.r2 ? btn('sec', 'Gravar na nuvem', { attrs: 'id="bk-r2"' }) : ''}</div>
        <p class="nota">Guarde a cópia baixada num lugar seguro (ela contém dados de clientes).</p></div></section>
      <section class="bloco"><h2>Restaurar de um arquivo</h2><div class="bloco-corpo">
        <p class="nota" style="margin-top:0">1. Escolha o arquivo · 2. Confira a verificação · 3. Confirme. Antes de substituir, o sistema guarda automaticamente uma cópia preventiva do estado atual.</p>
        <label class="anexo" for="bk-arq" style="margin-top:10px"><input id="bk-arq" type="file" accept=".json,application/json"><span>Escolher arquivo de backup (.json)</span><small>Nada é alterado nesta etapa.</small></label>
        <div id="bk-rel"></div></div></section>
    </div>
    <div class="coluna">
      <section class="bloco"><h2>Registro</h2><div class="bloco-corpo"><ul class="hist">${est.registros.map(r => `<li><span>${r.status === 'ok' ? '' : '<span class="pill al">falha</span> '}${esc(TIPO_BK[r.tipo] || r.tipo)}<small class="sub">${esc(r.detalhe || '')}${r.email ? ' · ' + esc(r.email) : ''}</small></span><small>${dataHora(r.criado_em)}</small></li>`).join('') || '<li>Nenhum registro ainda.</li>'}</ul></div></section>
      <section class="bloco"><h2>Cópias preventivas</h2><div class="bloco-corpo"><ul class="hist">${est.preventivas.map(x => `<li><span>${dataHora(x.criado_em)}<small class="sub">${Math.round(x.tamanho / 1024)} KB · guardada antes de uma restauração</small></span><button class="lnk-btn" data-prev="${esc(x.id)}">Baixar</button></li>`).join('') || '<li>Nenhuma ainda.</li>'}</ul><p class="nota">As 5 mais recentes ficam guardadas no banco.</p></div></section>
    </div></div>`;
  $('#bk-baixar', alvo).addEventListener('click', async () => { try { baixarJson(`jl-backup-${new Date().toISOString().slice(0, 10)}.json`, await api('GET', '/admin/backup')); aviso('Cópia baixada.'); confBackup(alvo); } catch (er) { aviso(er.message, 'erro'); } });
  $('#bk-r2', alvo)?.addEventListener('click', async () => { try { await api('POST', '/admin/backup', {}); aviso('Backup gravado na nuvem.'); confBackup(alvo); } catch (er) { aviso(er.message, 'erro'); confBackup(alvo); } });
  $$('[data-prev]', alvo).forEach(b => b.addEventListener('click', async () => baixarJson(`jl-preventivo-${b.dataset.prev}.json`, await api('GET', `/admin/backup/preventivo/${b.dataset.prev}`))));
  $('#bk-arq', alvo).addEventListener('change', async e => {
    const arq = e.target.files[0], rel = $('#bk-rel', alvo); if (!arq) return;
    let b; try { b = JSON.parse(await arq.text()); } catch { rel.innerHTML = '<p class="alerta" style="margin-top:14px">O arquivo não é um JSON válido. Nada foi alterado.</p>'; return; }
    const v = await api('POST', '/admin/backup/validar', b);
    const tabela = (cols, linhas) => `<div class="tab-rol" style="margin-top:12px"><table class="tab"><thead><tr>${cols.map((c, i) => `<th scope="col" class="${i ? 'num' : ''}">${c}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`;
    rel.innerHTML = `<div style="margin-top:16px">${v.valido ? `<p class="alerta info">Arquivo verificado: formato, campos obrigatórios e vínculos conferidos.${v.gerado_em ? ` Gerado em ${dataHora(v.gerado_em)}.` : ''}</p>` : '<p class="alerta">O arquivo não passou na verificação. Nada foi alterado.</p>'}
      ${v.erros.length ? `<ul class="dif">${v.erros.map(x => `<li class="r">${esc(x)}</li>`).join('')}</ul>` : ''}${v.avisos.length ? `<ul class="dif">${v.avisos.map(x => `<li class="a">${esc(x)}</li>`).join('')}</ul>` : ''}
      ${tabela(['Tabela', 'Agora', 'No arquivo'], Object.keys(v.atual).map(t => `<tr><td>${esc(t)}</td><td class="num">${v.atual[t]}</td><td class="num">${v.backup[t] ?? '—'}</td></tr>`))}
      ${v.valido ? `<form id="f-rest" class="cartao" style="margin-top:16px" novalidate><p style="margin:0">Todos os dados atuais serão substituídos pelos do arquivo. Uma cópia preventiva será guardada antes. Sua sessão continua ativa.</p>
        <div class="campo" data-campo="confirmacao"><label for="bk-conf">Para confirmar, digite RESTAURAR</label><div class="entrada"><input id="bk-conf" autocomplete="off" autocapitalize="characters"></div></div>
        ${btn('pri', 'Restaurar este backup', { submit: true })}</form>` : ''}</div>`;
    $('#f-rest', rel)?.addEventListener('submit', async ev => {
      ev.preventDefault(); const fr = ev.currentTarget; ev.submitter && (ev.submitter.disabled = true);
      try {
        const r = await api('POST', '/admin/backup/restaurar', { backup: b, confirmacao: $('#bk-conf').value.trim() });
        catCache = null;
        rel.innerHTML = `<p class="alerta ${r.confere ? 'info' : ''}" style="margin-top:16px">${r.confere ? 'Restauração concluída e conferida.' : 'Restauração concluída, mas a contagem não confere: veja a tabela.'} Cópia preventiva guardada.</p>
          ${tabela(['Tabela', 'Antes', 'Esperado', 'Depois'], Object.keys(r.depois).map(t => `<tr><td>${esc(t)}</td><td class="num">${r.antes[t]}</td><td class="num">${r.esperado[t]}</td><td class="num">${r.depois[t]}</td></tr>`))}`;
        aviso('Backup restaurado.'); contarNotificacoes();
      } catch (er) { mostrarErros(fr, er.campos); aviso(er.message, 'erro'); ev.submitter && (ev.submitter.disabled = false); }
    });
  });
}
async function confLixeira(alvo) {
  const lix = await api('GET', '/admin/lixeira');
  const TIP = { cliente: 'Cliente', briefing: 'Briefing', pergunta: 'Pergunta', item: 'Item do catálogo', categoria: 'Serviço', calculo: 'Cálculo' };
  let filtro = '';
  const desenhar = () => {
    const vis = lix.filter(i => !filtro || i.tipo === filtro);
    alvo.innerHTML = `<nav class="filtros" aria-label="Tipo"><button type="button" data-f="" aria-pressed="${!filtro}">Tudo <small>${lix.length}</small></button>${Object.entries(TIP).map(([k, n]) => `<button type="button" data-f="${k}" aria-pressed="${filtro === k}">${n} <small>${lix.filter(i => i.tipo === k).length}</small></button>`).join('')}</nav>
      <section class="bloco"><div class="bloco-corpo"><ul class="hist">${vis.map(i => `<li><span>${esc(i.titulo)}<small class="sub">${TIP[i.tipo]} · movido ${quando(i.excluido_em)}</small></span><button class="lnk-btn" data-restaurar="${esc(i.tabela)}/${esc(i.id)}">Restaurar</button></li>`).join('') || '<li>Lixeira vazia.</li>'}</ul>
      <p class="nota">Itens restaurados voltam com todos os vínculos (briefings, respostas e histórico). A exclusão definitiva não é feita pelo painel.</p></div></section>`;
    $$('[data-f]', alvo).forEach(b => b.addEventListener('click', () => { filtro = b.dataset.f; desenhar(); }));
    $$('[data-restaurar]', alvo).forEach(b => b.addEventListener('click', async () => {
      try { await api('POST', `/admin/lixeira/${b.dataset.restaurar}/restaurar`, {}); aviso('Restaurado.'); catCache = null; const [t, id] = b.dataset.restaurar.split('/'); lix.splice(lix.findIndex(x => x.tabela === t && x.id === id), 1); desenhar(); }
      catch (er) { aviso(er.message, 'erro'); }
    }));
  };
  desenhar();
}
async function confHistorico(alvo) {
  let ent = '', pag = 0, itens = [];
  const carregar = async (mais = false) => {
    const r = await api('GET', `/admin/auditoria?pagina=${pag}${ent ? '&entidade=' + ent : ''}`);
    itens = mais ? itens.concat(r.itens) : r.itens;
    const resumo = v => v == null ? '' : esc(JSON.stringify(v, null, 2)).slice(0, 4000);
    alvo.innerHTML = `<nav class="filtros" aria-label="Tipo"><button type="button" data-e="" aria-pressed="${!ent}">Tudo</button>${Object.entries(ENTIDADES).map(([k, n]) => `<button type="button" data-e="${k}" aria-pressed="${ent === k}">${n[0].toUpperCase() + n.slice(1)}</button>`).join('')}</nav>
      <section class="bloco"><div class="bloco-corpo"><ul class="hist">${itens.map(a => `<li><div style="min-width:0;flex:1">${a.antes || a.depois ? `<details><summary>${esc(ACOES[a.acao] || a.acao)} · ${esc(ENTIDADES[a.entidade] || a.entidade)}</summary>${a.antes ? `<pre><b>Antes</b>\n${resumo(a.antes)}</pre>` : ''}${a.depois ? `<pre><b>Depois</b>\n${resumo(a.depois)}</pre>` : ''}</details>` : `${esc(ACOES[a.acao] || a.acao)} · ${esc(ENTIDADES[a.entidade] || a.entidade)}`}<small class="sub">${esc(a.email || 'sistema')}</small></div><small>${dataHora(a.criado_em)}</small></li>`).join('') || '<li>Nenhum registro.</li>'}</ul>
      ${r.mais ? `<div class="acoes" style="margin-top:12px">${btn('sec', 'Carregar mais', { attrs: 'id="mais-h"' })}</div>` : ''}<p class="nota">Cada alteração fica registrada com data, autoria e o antes e depois. O histórico não pode ser editado pelo painel.</p></div></section>`;
    $$('[data-e]', alvo).forEach(b => b.addEventListener('click', () => { ent = b.dataset.e; pag = 0; carregar(); }));
    $('#mais-h', alvo)?.addEventListener('click', () => { pag++; carregar(true); });
  };
  await carregar();
}

/* ---------- Inicialização ---------- */
function entrar() {
  app.innerHTML = '';
  telaEntrar(app, { admin: true, aoEntrar: async r => {
    if (r.papel !== 'admin') { aviso('Este e-mail não tem acesso à administração.', 'erro'); location.href = '/'; return; }
    eu = await api('GET', '/eu'); primeira = true; location.hash = '#/painel';
  } });
}
const rotas = { entrar, painel, clientes, briefings, briefing, perguntas, catalogo: catalogoTela, calculadora, configuracoes, notificacoes };
const seguro = fn => async (...a) => {
  fechaFolha();
  try { await fn(...a); }
  catch (er) {
    if (er.status === 401) { eu = null; marcarSujo(false); location.hash = '#/entrar'; return; }
    if (er.status === 403) { app.innerHTML = `<div class="pagina-texto"><span class="etiqueta">Acesso restrito</span><h1>Esta área é da administração.</h1><p>${esc(er.message)}</p><p style="margin-top:18px">${btn('pri', 'Ir para a área do cliente', { href: '/' })}</p></div>`; return; }
    if (er.status === 404) { aviso(er.message, 'erro'); history.back(); return; }
    console.error(er); aviso(er.message || 'Algo deu errado.', 'erro');
  }
};
for (const k of Object.keys(rotas)) rotas[k] = seguro(rotas[k]);
const ir = roteador(rotas, 'painel', async nome => {
  if (nome !== 'entrar' && !eu) { location.hash = '#/entrar'; return false; }
  if (nome === 'entrar' && eu) { location.hash = '#/painel'; return false; }
  if (nome === 'entrar') $('.adm', app)?.remove();
  return true;
});
acompanharLargura(() => { const t = $('#topo'); if (t) desenharMarca(t, 'adm', { href: '#/painel', ja: true }); posicionarMarcador(); posicionarAbas($('.abas')); });
(async () => {
  ambiente = await marcarAmbiente();
  try { eu = await api('GET', '/eu'); } catch { eu = null; }
  if (eu && eu.papel !== 'admin') { location.href = '/'; return; }
  ir();
  setInterval(() => { if (eu && !document.hidden) contarNotificacoes(); }, 120000);
})();
