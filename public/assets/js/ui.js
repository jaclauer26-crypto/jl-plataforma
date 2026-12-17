// Utilitários de interface e componentes do Design System, compartilhados pela área do cliente e pela administração.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// Escapa texto para HTML. Todo dado vindo da API passa por aqui antes de ir para innerHTML.
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const brl = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const brlSem = n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (n, d = 2) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const data = iso => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const dataHora = iso => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
// "hoje, 10:42", "ontem, 18:05" ou "1 dez".
export function quando(iso) {
  if (!iso) return '—';
  const d = new Date(iso), h = new Date(), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(h) - dia(d)) / 86400000);
  if (dif === 0) return `hoje, ${hora}`;
  if (dif === 1) return `ontem, ${hora}`;
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== h.getFullYear() ? { year: 'numeric' } : {}) }).replace('.', '');
}
export const reduzMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Tela compacta: largura real disponível de até 760 px (reconhecida automaticamente, sem escolha manual).
export const compacto = () => (document.documentElement.clientWidth || innerWidth) <= 760;
export const iniciais = t => String(t || '').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('') || 'JL';

// Lê número no formato brasileiro (1.234,56) ou internacional.
export function lerNumero(v) {
  const t = String(v ?? '').trim().replace(/\s|R\$|%/g, '');
  if (!t) return NaN;
  const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, '');
  return Number(n);
}
export const pc = v => String(v ?? '').replace('.', ',');

/* ---------- Ícones (traço 1,6, 24 px) ---------- */
const sv = (d, w = 1.6) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I = {
  painel: sv('<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 4v4h6V4z"/>'),
  clientes: sv('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4M16 4.6a3.2 3.2 0 0 1 0 6.4M18 14.8c1.7.6 2.8 2.4 3 5.2"/>'),
  briefings: sv('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>'),
  perguntas: sv('<path d="M4 5h16v11H9l-5 4z"/><path d="M10 9.2a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.4M12 14.2v.1"/>'),
  catalogo: sv('<path d="M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4"/>'),
  calc: sv('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>'),
  config: sv('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  mais: sv('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  voltar: sv('<path d="M15 5l-7 7 7 7"/>', 1.8),
  novo: sv('<path d="M12 5v14M5 12h14"/>', 2),
  sino: sv('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>'),
  sair: sv('<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>'),
  busca: sv('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'),
  copiar: sv('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  duplicar: sv('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M14 11v6M11 14h6M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  link: sv('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>'),
  editar: sv('<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>'),
  lixeira: sv('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
  pega: sv('<circle cx="9" cy="6" r="1.1"/><circle cx="15" cy="6" r="1.1"/><circle cx="9" cy="12" r="1.1"/><circle cx="15" cy="12" r="1.1"/><circle cx="9" cy="18" r="1.1"/><circle cx="15" cy="18" r="1.1"/>'),
  cima: sv('<path d="M6 15l6-6 6 6"/>', 1.8), baixo: sv('<path d="M6 9l6 6 6-6"/>', 1.8),
  x: sv('<path d="M6 6l12 12M18 6L6 18"/>', 1.8),
  olho: sv('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  baixar: sv('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'), enviar: sv('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  escudo: sv('<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/>'),
  arquivo: sv('<path d="M4 7h16v13H4zM3 4h18v3H3zM10 11h4"/>'),
  seta: sv('<path d="M5 12h13M13 6l6 6-6 6"/>', 2)
};
const FIO_BTN = '<svg class="fio-btn" viewBox="0 0 120 6" preserveAspectRatio="none" aria-hidden="true"><path d="M1 3 C 20 0, 40 6, 60 3 S 100 0, 119 3"/></svg>';
// Botão do estúdio: cápsula, seta em círculo e um fio que se desenha no hover. tipo: pri | sec | ter.
export function btn(tipo, rotulo, { href, attrs = '', icone, submit = false, cls = '' } = {}) {
  const ic = tipo === 'ter' ? '' : `<span class="seta">${icone || I.seta}</span>${FIO_BTN}`;
  const conteudo = `<span>${rotulo}</span>${ic}`;
  return href ? `<a class="btn btn-${tipo} ${cls}" href="${href}" ${attrs}>${conteudo}</a>`
    : `<button class="btn btn-${tipo} ${cls}" type="${submit ? 'submit' : 'button'}" ${attrs}>${conteudo}</button>`;
}

/* ---------- Pedidos de criação sem duplicar ----------
   Cada pedido leva uma chave única. Se o mesmo pedido for repetido (clique duplo, conexão lenta, página recarregada),
   a chave é a mesma e o servidor devolve o registro já criado. Pedido diferente (outro cliente ou serviços) gera chave nova. */
export function chavePedido(nome, dados) {
  const k = `jl-pedido-${nome}`, ass = JSON.stringify(dados);
  let p = null; try { p = JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { /* sem armazenamento: segue com chave nova */ }
  if (!p || p.ass !== ass) { p = { ass, chave: (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').padEnd(24, '0') }; try { sessionStorage.setItem(k, JSON.stringify(p)); } catch { /* ignora */ } }
  return p.chave;
}
export function fimPedido(nome) { try { sessionStorage.removeItem(`jl-pedido-${nome}`); } catch { /* ignora */ } }

/* ---------- API ---------- */
export class ErroApi extends Error {
  constructor(status, d) { super(d?.erro || 'Erro inesperado.'); this.status = status; this.campos = d?.campos || {}; this.parecido = d?.parecido || null; this.equivalente = d?.equivalente || null; }
}
export async function api(metodo, caminho, corpo) {
  const op = { method: metodo, headers: { 'x-jl': '1' }, credentials: 'same-origin' };
  if (corpo instanceof FormData) op.body = corpo;
  else if (corpo !== undefined) { op.body = JSON.stringify(corpo); op.headers['content-type'] = 'application/json'; }
  let r;
  try { r = await fetch('/api' + caminho, op); } catch { throw new ErroApi(0, { erro: 'Sem conexão. Verifique a internet e tente de novo.' }); }
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new ErroApi(r.status, d);
  return d;
}

/* ---------- Avisos, erros de campo e diálogos ---------- */
export function aviso(msg, tipo = 'info') {
  $('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', tipo === 'erro' ? 'alert' : 'status'); t.dataset.tipo = tipo; t.textContent = msg;
  document.body.append(t); clearTimeout(aviso.t); aviso.t = setTimeout(() => t.remove(), tipo === 'erro' ? 6500 : 3600);
}
// Mostra erros de campo vindos da API (data-campo="chave" no container do campo).
export function mostrarErros(raiz, campos = {}, focar = true) {
  $$('.campo-erro[data-auto]', raiz).forEach(e => e.remove());
  $$('[aria-invalid]', raiz).forEach(e => e.removeAttribute('aria-invalid'));
  let primeiro = null;
  for (const [k, msg] of Object.entries(campos || {})) {
    const box = raiz.querySelector(`[data-campo="${CSS.escape(k)}"]`);
    if (!box) continue;
    const p = document.createElement('p'); p.className = 'campo-erro'; p.dataset.auto = '1'; p.textContent = msg; box.append(p);
    const inp = box.querySelector('input:not([type=hidden]), select, textarea'); if (inp) { inp.setAttribute('aria-invalid', 'true'); primeiro ||= inp; }
  }
  if (focar && primeiro) { primeiro.focus(); primeiro.scrollIntoView({ block: 'center', behavior: reduzMovimento() ? 'auto' : 'smooth' }); }
}
// Diálogo genérico: html do corpo + botões. Resolve com o valor do botão (ou null ao fechar).
export function dialogo(html, { largo = false, aoAbrir } = {}) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'dialogo' + (largo ? ' largo' : '');
    d.innerHTML = `<form method="dialog">${html}</form>`;
    document.body.append(d); d.showModal(); aoAbrir?.(d);
    d.addEventListener('close', () => { res(d.returnValue || null); d.remove(); });
  });
}
export function confirmar(texto, rotuloOk = 'Confirmar', { titulo = '', perigo = false } = {}) {
  return dialogo(`${titulo ? `<h2>${esc(titulo)}</h2>` : ''}<p>${esc(texto)}</p>
    <div class="dialogo-acoes"><button class="btn btn-ter" value="nao">Cancelar</button><button class="btn ${perigo ? 'btn-sec' : 'btn-pri'}" value="sim" autofocus><span>${esc(rotuloOk)}</span></button></div>`).then(v => v === 'sim');
}
export async function copiar(texto, msg = 'Copiado.') {
  try { await navigator.clipboard.writeText(texto); aviso(msg); return true; }
  catch { aviso('Não foi possível copiar automaticamente. Selecione e copie o texto.', 'erro'); return false; }
}
export function baixarJson(nome, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- Edição não salva ---------- */
let sujo = false;
export const marcarSujo = (v = true) => { sujo = v; };
export const estaSujo = () => sujo;
// Liga um formulário: qualquer alteração marca "não salvo" até salvar ou cancelar.
export function vigiar(form) { sujo = false; form.addEventListener('input', () => { sujo = true; }); form.addEventListener('change', () => { sujo = true; }); }
addEventListener('beforeunload', e => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- Marca e fios: um único desenho, nas mesmas coordenadas ---------- */
function ondaSobe(W, y0, y1, amp, k, fase, s0 = 0) {
  const pts = [];
  for (let x = 0; x <= W + 1; x += W / 30) {
    const t = x / W, e = t * t * (3 - 2 * t), base = y0 + (y1 - y0) * e;
    pts.push([x, base + s0 * x * Math.exp(-x / 110) + amp * (1 - Math.exp(-x / 160)) * Math.sin(k * t * Math.PI * 2 - fase)]);
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}, ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
const LOGO = '/assets/img/logo-fundo-escuro.png';
let idMarca = 0;
/* Linhas: nascem da ponta do sublinhado vermelho sob "ESTÚDIO CRIATIVO" (72,1% x 85,3% do desenho) e sobem para a direita, abrindo-se.
   A linha vermelha continua o sublinhado, junto com as outras. Com "reduzir movimento", ficam paradas. */
function marcaComFios(W, H, lx, ly, lw, { revelar = false, href = '', ja = false } = {}) {
  const lh = lw * 840 / 1174, N = 12, id = 'cm' + (++idMarca);
  const sx = lx + lw * .7206, sy = ly + lh * .8532;
  const linhas = [
    { cls: 'b2', y1: H * .38, amp: 9, k: 1.2, f0: 1.2, dur: 24 },
    { cls: 'b1', y1: H * .62, amp: 8, k: 1.5, f0: 2.2, dur: 20 },
    { cls: 'b3', y1: H * .74, amp: 10, k: 1.0, f0: .4, dur: 17 }
  ];
  const verm = { cls: 'vm', y1: H * .50, amp: 9, k: 1.3, f0: 3.1, dur: 22 };
  const L = W - sx;
  const path = (l, cls) => `<path class="${cls}" d="${ondaSobe(L, sy, l.y1, l.amp, l.k, l.f0, -0.28)}"><animate attributeName="d" dur="${l.dur}s" repeatCount="indefinite" values="${Array.from({ length: N + 1 }, (_, i) => ondaSobe(L, sy, l.y1, l.amp, l.k, l.f0 + i / N * Math.PI * 2, -0.28)).join(';')}"/></path>`;
  const anima = revelar && !reduzMovimento();
  const img = `<image href="${LOGO}" x="${lx}" y="${ly}" width="${lw}" height="${lh.toFixed(1)}" ${anima ? `clip-path="url(#${id})"` : ''}/>`;
  return `<svg class="marca-fios" width="100%" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="jacque lauer · Estúdio Criativo · Ideias em movimento">
    ${anima ? `<defs><clipPath id="${id}"><rect x="${lx}" y="0" width="0" height="${H}" data-revela="${lw}"/></clipPath></defs>` : ''}
    ${href ? `<a href="${href}" aria-label="Ir para o início">${img}</a>` : img}
    <g class="fios desenha${ja ? ' ja' : ''}" transform="translate(${sx.toFixed(1)} 0)" aria-hidden="true">${linhas.map(l => path(l, l.cls)).join('')}${path(linhas[2], 'luz')}${path(verm, 'vm')}${path(verm, 'luz v')}</g>
  </svg>`;
}
// Cabeçalho com a marca: composição própria para computador e para celular.
// tipo 'adm' (painel e telas internas) ou 'cli' (entrada do cliente, marca maior).
export function desenharMarca(alvo, tipo, { revelar = false, href = '', ja = false } = {}) {
  if (!alvo) return;
  const W = Math.max(300, Math.round(alvo.clientWidth || document.documentElement.clientWidth));
  let svg;
  if (compacto()) {
    const [frac, max] = tipo === 'cli' ? [.58, 232] : [.5, 196];
    const lw = Math.round(Math.min(max, W * frac)), lh = lw * 840 / 1174;
    svg = marcaComFios(W, Math.round(lh + 34), 16, 18, lw, { revelar, href, ja });
  } else svg = tipo === 'cli' ? marcaComFios(W, 300, 64, 34, 340, { revelar, href, ja }) : marcaComFios(W, 232, 40, 26, 268, { revelar, href, ja });
  const velho = alvo.querySelector('.marca-fios');
  if (velho) velho.outerHTML = svg; else alvo.insertAdjacentHTML('afterbegin', svg);
  const novo = alvo.querySelector('.marca-fios');
  $$('.fios path', novo).forEach(p => p.style.setProperty('--len', Math.ceil(p.getTotalLength() * 1.05) + 2));
  if (reduzMovimento()) novo.pauseAnimations?.();
  $$('rect[data-revela]', novo).forEach(r => {
    const fim = Number(r.dataset.revela), t0 = performance.now() + 150, ease = k => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const passo = t => { const k = Math.max(0, Math.min(1, (t - t0) / 1600)); r.setAttribute('width', (fim * ease(k)).toFixed(1)); if (k < 1) requestAnimationFrame(passo); };
    requestAnimationFrame(passo);
  });
}
// Redesenha só o cabeçalho quando a largura muda de verdade (girar o celular, redimensionar a janela).
// Ignora a barra de endereço do iPhone, que muda só a altura. Nunca mexe nos formulários.
export function acompanharLargura(fn) {
  let larg = document.documentElement.clientWidth, t;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { const w = document.documentElement.clientWidth; if (Math.abs(w - larg) < 2) return; larg = w; fn(); }, 200); });
}

/* ---------- Microinterações ---------- */
export function contar(el, fim, ms = 900, fmt = v => String(Math.round(v))) {
  if (reduzMovimento()) { el.textContent = fmt(fim); return; }
  const t0 = performance.now(), ini = Number(el.dataset.atual || 0);
  const passo = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(ini + (fim - ini) * e); if (k < 1) requestAnimationFrame(passo); else el.dataset.atual = fim; };
  requestAnimationFrame(passo);
}
export function sparkline(v) {
  const max = Math.max(...v), min = Math.min(...v), W = 200, H = 40;
  const pts = v.map((y, i) => [i / Math.max(1, v.length - 1) * W, H - 4 - (y - min) / ((max - min) || 1) * (H - 10)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return `<svg class="linha-k" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${d} L${W} ${H} L0 ${H} Z"/><path d="${d}"/></svg>`;
}
// Indicador que desliza até a aba selecionada.
export function posicionarAbas(ab) {
  if (!ab) return;
  let ind = $('.ind', ab); if (!ind) { ind = document.createElement('span'); ind.className = 'ind'; ind.setAttribute('aria-hidden', 'true'); ab.prepend(ind); }
  const b = $('[aria-selected="true"]', ab); if (!b) { ind.style.opacity = 0; return; }
  ind.style.opacity = 1; ind.style.width = b.offsetWidth + 'px'; ind.style.transform = `translateX(${b.offsetLeft}px)`;
}

/* ---------- Roteador por hash ---------- */
// rotas = { 'nome': fn(...params) }. "#/briefing/abc" → rota 'briefing', params ['abc']. Parâmetros de busca ficam em consulta().
export const consulta = () => new URLSearchParams(location.hash.split('?')[1] || '');
export function roteador(rotas, padrao, antes) {
  let atual = location.hash, ignorar = false;
  const ir = async () => {
    if (ignorar) { ignorar = false; return; }
    if (sujo && location.hash !== atual) {
      if (!(await confirmar('Há alterações que ainda não foram salvas. Sair mesmo assim?', 'Sair sem salvar', { titulo: 'Alterações não salvas', perigo: true }))) {
        ignorar = true; history.replaceState(null, '', atual || '#'); return;
      }
      sujo = false;
    }
    atual = location.hash;
    const partes = (location.hash.replace(/^#\/?/, '').split('?')[0] || padrao).split('/');
    const nome = rotas[partes[0]] ? partes[0] : padrao;
    if (antes && !(await antes(nome))) return;
    sujo = false;
    await rotas[nome](...partes.slice(1).map(decodeURIComponent));
    if (ir.ja) { scrollTo(0, 0); $('#app')?.focus({ preventScroll: true }); }
    ir.ja = true;
    document.dispatchEvent(new CustomEvent('rota', { detail: nome }));
  };
  addEventListener('hashchange', ir);
  return ir;
}

/* ---------- Entrada por código (cliente e administração) ---------- */
export function telaEntrar(alvo, { admin = false, aoEntrar }) {
  let email = '', pedido = null, passo = 1;
  const desenhar = () => {
    alvo.innerHTML = `<div class="cli">
      <div class="cli-topo" id="cli-topo"></div>
      <section class="cli-arte">
        <div class="entra entra-2"><h1>${admin ? 'O estúdio, <em>em movimento.</em>' : 'Vamos dar forma à <em>sua ideia.</em>'}</h1>
          <p>${admin ? 'Painel de gestão do Jacque Lauer Estúdio Criativo: clientes, briefings, preços e configurações.' : 'Conte sobre o seu projeto no seu ritmo. Você pode parar e continuar depois; suas respostas ficam guardadas.'}</p></div>
        ${admin ? '' : '<div class="passos entra entra-3"><span><b>01</b>Escolha os serviços</span><span><b>02</b>Responda ao briefing</span><span><b>03</b>Receba a proposta</span></div>'}
      </section>
      <section class="cli-form" aria-labelledby="t-ent">
        <div class="entra"><span class="etiqueta">${admin ? 'Administração' : 'Área do cliente'}</span><h2 id="t-ent">${passo === 1 ? (admin ? 'Entrar no painel' : 'Entrar ou começar') : pedido?.chaveAdmin ? 'Chave de acesso' : 'Confira seu e-mail'}</h2></div>
        ${passo === 1 ? `
        <p class="lead entra entra-2">Sem senha para lembrar. ${admin ? 'Informe o e-mail da administração.' : 'Enviamos um código de 6 dígitos para o seu e-mail.'}</p>
        <form class="cartao entra entra-3" id="f-email" novalidate>
          <div class="campo" data-campo="email"><label for="e-mail">Seu e-mail</label><div class="entrada"><input id="e-mail" type="email" inputmode="email" autocomplete="email" placeholder="voce@empresa.com.br" value="${esc(email)}" required></div></div>
          ${btn('pri', admin ? 'Continuar' : 'Receber código', { submit: true, cls: 'btn-largo' })}
        </form>` : `
        ${pedido?.chaveAdmin ? '<p class="msg-ok entra"><span>✓</span><span>Ambiente de teste sem envio de e-mail: digite a chave de acesso da administração.</span></p>'
          : `<p class="msg-ok entra"><span>✓</span><span>Enviamos um código para <b>${esc(email)}</b>. Ele vale por 10 minutos.</span></p>`}
        ${pedido?.codigoTeste ? `<p class="msg-teste">Ambiente de teste: o código é <b class="num">${esc(pedido.codigoTeste)}</b>.</p>` : ''}
        <form class="cartao entra entra-2" id="f-cod" novalidate>
          ${pedido?.chaveAdmin ? `<div class="campo" data-campo="codigo"><label for="chave">Chave de acesso</label><div class="entrada"><input id="chave" type="password" autocomplete="current-password" required></div></div>`
            : `<div class="campo" data-campo="codigo"><label for="k1">Código de 6 dígitos</label>
            <div class="codigo">${[1, 2, 3, 4, 5, 6].map(i => `<input id="k${i}" inputmode="numeric" pattern="[0-9]*" maxlength="${i === 1 ? 6 : 1}" aria-label="Dígito ${i}" autocomplete="${i === 1 ? 'one-time-code' : 'off'}">`).join('')}</div></div>`}
          ${pedido?.novo ? `<div class="campo" data-campo="nome"><label for="e-nome">Seu nome</label><div class="entrada"><input id="e-nome" autocomplete="name" maxlength="120"></div></div>` : ''}
          ${pedido?.consentimento ? `<div data-campo="consentimento"><label class="check"><input type="checkbox" id="e-lgpd"><span>Concordo que o estúdio use meus dados para responder ao meu pedido, conforme a <a href="/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>. Posso pedir a exclusão quando quiser.</span></label></div>` : ''}
          ${btn('pri', 'Entrar', { submit: true, cls: 'btn-largo' })}
          <div class="acoes" style="justify-content:space-between">${btn('ter', 'Usar outro e-mail', { attrs: 'id="trocar"' })}${pedido?.chaveAdmin ? '' : btn('ter', 'Reenviar código', { attrs: 'id="reenviar"' })}</div>
        </form>`}
      </section>
      <div class="cli-pe"><span>jacque lauer · Estúdio Criativo</span><a href="/privacidade.html">Privacidade</a><span>${admin ? '<a href="/">Área do cliente</a>' : 'Dúvidas? Responda o e-mail do estúdio.'}</span></div>
    </div>`;
    desenharMarca($('#cli-topo', alvo), 'cli', { revelar: true });
    ligar();
  };
  const pedir = async btnEl => {
    if (btnEl) btnEl.disabled = true;
    try { pedido = await api('POST', '/auth/codigo', { email }); passo = 2; desenhar(); ($('#k1', alvo) || $('#chave', alvo))?.focus(); }
    catch (er) { const f = $('#f-email', alvo); if (f) mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
    finally { if (btnEl) btnEl.disabled = false; }
  };
  const ligar = () => {
    $('#f-email', alvo)?.addEventListener('submit', e => { e.preventDefault(); email = $('#e-mail', alvo).value.trim(); pedir(e.submitter); });
    $('#trocar', alvo)?.addEventListener('click', () => { passo = 1; desenhar(); $('#e-mail', alvo)?.focus(); });
    $('#reenviar', alvo)?.addEventListener('click', e => pedir(e.currentTarget));
    const ks = $$('.codigo input', alvo);
    ks.forEach((k, i) => {
      k.addEventListener('input', () => {
        const dig = k.value.replace(/\D/g, '');
        if (dig.length > 1) { dig.slice(0, 6).split('').forEach((d, j) => { if (ks[j]) ks[j].value = d; }); ks[Math.min(5, dig.length - 1)].focus(); return; }
        k.value = dig.slice(0, 1); if (k.value && ks[i + 1]) ks[i + 1].focus();
      });
      k.addEventListener('keydown', e => { if (e.key === 'Backspace' && !k.value && ks[i - 1]) ks[i - 1].focus(); });
    });
    $('#f-cod', alvo)?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.currentTarget, b = e.submitter; if (b) b.disabled = true;
      const codigo = pedido?.chaveAdmin ? $('#chave', alvo).value : ks.map(k => k.value).join('');
      try { aoEntrar(await api('POST', '/auth/verificar', { email, codigo, nome: $('#e-nome', alvo)?.value, consentimento: !!$('#e-lgpd', alvo)?.checked })); }
      catch (er) { mostrarErros(f, er.campos); aviso(er.message, 'erro'); }
      finally { if (b) b.disabled = false; }
    });
  };
  desenhar();
  acompanharLargura(() => desenharMarca($('#cli-topo', alvo), 'cli', { ja: true }));
}

// Selo visível fora de produção, para não confundir o ambiente de testes com o real.
export async function marcarAmbiente() {
  try { const r = await api('GET', '/ambiente'); document.body.dataset.ambiente = r.ambiente; if (r.ambiente !== 'producao') { const s = document.createElement('div'); s.className = 'ambiente-teste'; s.textContent = 'Ambiente de teste'; document.body.append(s); } return r.ambiente; } catch { return null; }
}
