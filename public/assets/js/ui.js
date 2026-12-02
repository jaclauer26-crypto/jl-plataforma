// Utilitários de interface compartilhados pela área do cliente e pela administração.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// Escapa texto para HTML. Todo dado vindo da API passa por aqui antes de ir para innerHTML.
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const brl = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const num = (n, d = 2) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const data = iso => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const dataHora = iso => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const reduzMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Lê número no formato brasileiro (1.234,56) ou internacional.
export function lerNumero(v) {
  const t = String(v ?? '').trim().replace(/\s|R\$|%/g, '');
  if (!t) return NaN;
  const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, '');
  return Number(n);
}

export class ErroApi extends Error {
  constructor(status, d) { super(d?.erro || 'Erro inesperado.'); this.status = status; this.campos = d?.campos || {}; }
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

export function aviso(msg, tipo = 'info') {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.append(t); }
  t.textContent = msg; t.dataset.tipo = tipo; t.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { t.hidden = true; }, tipo === 'erro' ? 6000 : 3500);
}

// Mostra erros de campo vindos da API (data-campo="chave" no container do campo).
export function mostrarErros(raiz, campos = {}, focar = true) {
  $$('.campo-erro[data-auto]', raiz).forEach(e => e.remove());
  $$('[aria-invalid]', raiz).forEach(e => e.removeAttribute('aria-invalid'));
  let primeiro = null;
  for (const [k, msg] of Object.entries(campos)) {
    const box = raiz.querySelector(`[data-campo="${CSS.escape(k)}"]`);
    if (!box) continue;
    const p = document.createElement('p'); p.className = 'campo-erro'; p.dataset.auto = '1'; p.textContent = msg; box.append(p);
    const inp = box.querySelector('input, select, textarea'); if (inp) { inp.setAttribute('aria-invalid', 'true'); primeiro ||= inp; }
  }
  if (focar) primeiro?.focus();
}

export function confirmar(texto, rotuloOk = 'Confirmar') {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'dialogo';
    d.innerHTML = `<form method="dialog"><p>${esc(texto)}</p><div class="dialogo-acoes"><button class="btn btn-ter" value="nao">Cancelar</button><button class="btn btn-pri" value="sim">${esc(rotuloOk)}</button></div></form>`;
    document.body.append(d); d.showModal();
    d.addEventListener('close', () => { res(d.returnValue === 'sim'); d.remove(); });
  });
}

export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); aviso('Copiado.'); } catch { aviso('Não foi possível copiar automaticamente.', 'erro'); }
}

export function baixarJson(nome, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fio = (cls = '') => `<svg class="fio ${cls}" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path pathLength="1" d="M0 86 C 180 40, 320 112, 520 74 S 860 18, 1010 58 S 1160 96, 1200 70"/></svg>`;
export const logo = (cls = '', base = '/assets/img/') => `<span class="logo ${cls}"><img src="${base}logomarca.png" alt="jacque lauer — Estúdio Criativo — Ideias em movimento" width="1536" height="1024" decoding="async"></span>`;

// Linhas que se desenham conforme a rolagem.
export function animarFios() {
  const fios = $$('.fio path');
  if (reduzMovimento()) { fios.forEach(p => { p.style.strokeDashoffset = 0; }); return; }
  const tick = () => fios.forEach(p => {
    const r = p.closest('svg').getBoundingClientRect();
    p.style.strokeDashoffset = String(1 - Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.7))));
  });
  tick();
  if (!animarFios.ligado) { animarFios.ligado = true; addEventListener('scroll', () => requestAnimationFrame(() => animarFios.tick?.()), { passive: true }); }
  animarFios.tick = tick;
}

// Roteador por hash: rotas = { 'nome': fn(params) }. "#/briefing/abc" → rota 'briefing', params ['abc'].
export function roteador(rotas, padrao, antes) {
  const ir = async () => {
    const partes = (location.hash.replace(/^#\/?/, '') || padrao).split('/');
    const nome = rotas[partes[0]] ? partes[0] : padrao;
    if (antes && !(await antes(nome))) return;
    const trocar = () => rotas[nome](...partes.slice(1).map(decodeURIComponent));
    if (document.startViewTransition && !reduzMovimento() && ir.ja) {
      const vt = document.startViewTransition(trocar); [vt.ready, vt.finished, vt.updateCallbackDone].forEach(p => p?.catch(() => {}));
    } else await trocar();
    if (ir.ja) { scrollTo(0, 0); $('#app')?.focus({ preventScroll: true }); }
    ir.ja = true;
    document.dispatchEvent(new CustomEvent('rota', { detail: nome }));
  };
  addEventListener('hashchange', ir);
  return ir;
}

// Fluxo de entrada por código (usado pelas duas áreas).
export function telaEntrar(alvo, { titulo, admin = false, aoEntrar }) {
  alvo.innerHTML = `
    <section class="tela tela-entrar" aria-labelledby="t-entrar">
      <div class="entrar-grade">
        ${admin ? `<div class="boas-marca">${logo('logo-hero')}</div>` : ''}
        <div>
          <p class="sobre">${admin ? 'Administração' : 'Área do cliente'}</p>
          <h1 id="t-entrar" class="display">${titulo}</h1>
          <form id="f-email" class="entrar" novalidate>
            <div data-campo="email"><label for="email">Seu e-mail</label>
            <div class="entrar-linha"><input id="email" type="email" inputmode="email" autocomplete="email" required placeholder="voce@empresa.com.br">
            <button class="btn btn-pri" type="submit">Receber código</button></div></div>
            <p class="nota">Enviamos um código de 6 dígitos. Sem senha para lembrar.</p>
          </form>
          <form id="f-codigo" class="entrar" novalidate hidden>
            <p class="lead" id="cod-info"></p>
            <div data-campo="codigo"><label for="codigo">Código</label>
            <input id="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></div>
            <div id="novo-cad" hidden>
              <div data-campo="nome"><label for="nome">Seu nome</label><input id="nome" type="text" autocomplete="name" maxlength="120"></div>
              <div data-campo="consentimento" class="consent"><label><input type="checkbox" id="consent"> Li e aceito a <a href="/privacidade.html" target="_blank" rel="noopener">política de privacidade</a>. Meus dados serão usados apenas para atendimento e elaboração de propostas.</label></div>
            </div>
            <div class="acoes"><button class="btn btn-pri" type="submit">Entrar</button><button class="btn btn-ter" type="button" id="trocar">Usar outro e-mail</button></div>
          </form>
        </div>
      </div>
    </section>`;
  const fe = $('#f-email', alvo), fc = $('#f-codigo', alvo);
  let email = '', novo = false;
  fe.addEventListener('submit', async e => {
    e.preventDefault();
    email = $('#email', alvo).value.trim();
    const btn = fe.querySelector('button'); btn.disabled = true;
    try {
      const r = await api('POST', '/auth/codigo', { email });
      novo = r.novo && !admin;
      fe.hidden = true; fc.hidden = false; $('#novo-cad', alvo).hidden = !novo;
      $('#cod-info', alvo).textContent = `Enviamos o código para ${email}. Ele vale por 10 minutos.`;
      if (r.codigoTeste) { $('#cod-info', alvo).textContent += ` Ambiente de teste: o código é ${r.codigoTeste}.`; }
      if (r.chaveAdmin) { $('#cod-info', alvo).textContent = 'Ambiente de teste sem e-mail: digite a chave de acesso da administração.'; $('label[for=codigo]', alvo).textContent = 'Chave de acesso'; const i = $('#codigo', alvo); i.removeAttribute('maxlength'); i.removeAttribute('pattern'); i.type = 'password'; i.inputMode = 'text'; i.autocomplete = 'current-password'; }
      $('#codigo', alvo).focus();
    } catch (er) { mostrarErros(fe, er.campos); aviso(er.message, 'erro'); } finally { btn.disabled = false; }
  });
  fc.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = fc.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const r = await api('POST', '/auth/verificar', { email, codigo: $('#codigo', alvo).value, nome: $('#nome', alvo).value, consentimento: $('#consent', alvo).checked });
      aoEntrar(r);
    } catch (er) { mostrarErros(fc, er.campos); aviso(er.message, 'erro'); } finally { btn.disabled = false; }
  });
  $('#trocar', alvo).addEventListener('click', () => { fc.hidden = true; fe.hidden = false; $('#email', alvo).focus(); });
}

// Selo visível no ambiente de teste, para não confundir com produção.
export async function marcarAmbiente() {
  try { const r = await api('GET', '/ambiente'); if (r.ambiente !== 'producao') { const s = document.createElement('div'); s.className = 'ambiente-teste'; s.textContent = 'Ambiente de teste'; document.body.append(s); } } catch {}
}
