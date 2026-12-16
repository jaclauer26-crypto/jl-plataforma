// Campos do briefing: o mesmo desenho na área do cliente, no preenchimento pela administração e na pré-visualização do editor.
import { $$, esc } from './ui.js';
import { vazio } from './nucleo.js';

export const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const REF_CLASSES = { minimalista: 'minimal', editorial: 'editorial', organico: 'organico', tecnologico: 'tecno', vibrante: 'vibrante', classico: 'classico' };
const valorOp = o => (typeof o === 'string' ? o : o?.valor);
// Opção "Outra/Outras/Outro": abre um campo para especificar; a resposta fica gravada como "Outras: texto".
export const ehOutro = o => /^outr[ao]s?$/i.test(String(o ?? '').trim());
const comecaOutro = (x, o) => typeof x === 'string' && x.startsWith(`${o}: `);
const marcado = (v, o) => [].concat(v ?? []).some(x => x === o || (ehOutro(o) && comecaOutro(x, o)));
const textoOutro = (v, o) => { const x = [].concat(v ?? []).find(y => comecaOutro(y, o)); return x ? x.slice(o.length + 2) : ''; };
const campoOutro = (id, o, v) => `<div class="outro-wrap" data-outro="${esc(o)}" ${marcado(v, o) ? '' : 'hidden'}><label class="q-sub" for="${id}-outro">Qual? Especifique</label><input id="${id}-outro" class="outro-txt" type="text" maxlength="200" value="${esc(textoOutro(v, o))}"></div>`;

// p: pergunta; v: valor atual; anexos: lista; opts.interna: mostra o selo "interna"; opts.semAnexo: texto no lugar do envio.
export function campo(p, v, anexos = [], { prefixo = 'q', semAnexo = '' } = {}) {
  const id = `${prefixo}-${slug(p.chave)}`;
  const ajuda = p.ajuda ? `<p class="ajuda" id="${id}-a">${esc(p.ajuda)}</p>` : '';
  const desc = p.ajuda ? `aria-describedby="${id}-a"` : '';
  const req = p.obrigatoria ? ' <span class="obrig" aria-label="obrigatória">*</span>' : '';
  const interna = p.visivel_cliente === 0 || p.visivel_cliente === false ? '<span class="tag-int">interna</span>' : '';
  const ops = (p.opcoes || []).map(valorOp);
  const radio = (val, txt) => `<label class="opc"><input type="radio" name="${id}" value="${esc(val)}" ${v === val || (ehOutro(val) && comecaOutro(v, val)) ? 'checked' : ''}><span>${esc(txt)}</span></label>`;
  let corpo;
  switch (p.tipo) {
    case 'texto_longo': return `<div class="q" data-campo="${esc(p.chave)}"><label class="q-rot" for="${id}">${esc(p.rotulo)}${req}${interna}</label>${ajuda}<textarea id="${id}" rows="4" maxlength="5000" ${desc}>${esc(v ?? '')}</textarea></div>`;
    case 'texto': case 'email': case 'telefone': case 'data': case 'numero': {
      const t = { texto: 'text', email: 'email', telefone: 'tel', data: 'date', numero: 'number' }[p.tipo];
      const extra = p.tipo === 'numero' ? 'inputmode="numeric" min="0"' : p.tipo === 'email' ? 'autocomplete="email" inputmode="email"' : p.tipo === 'telefone' ? 'autocomplete="tel" inputmode="tel"' : '';
      return `<div class="q" data-campo="${esc(p.chave)}"><label class="q-rot" for="${id}">${esc(p.rotulo)}${req}${interna}</label>${ajuda}<input id="${id}" type="${t}" value="${esc(v ?? '')}" maxlength="500" ${extra} ${desc}></div>`;
    }
    case 'escolha': corpo = `<div class="opcs">${ops.map(o => radio(o, o)).join('')}</div>${ops.filter(ehOutro).map(o => campoOutro(id, o, v)).join('')}`; break;
    case 'sim_nao': corpo = `<div class="opcs">${radio('sim', 'Sim')}${radio('nao', 'Não')}</div>`; break;
    case 'multipla': corpo = `<div class="chips">${ops.map(o => `<label class="chip"><input type="checkbox" value="${esc(o)}" ${marcado(v, o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>${ops.filter(ehOutro).map(o => campoOutro(id, o, v)).join('')}`; break;
    case 'referencias': corpo = `<div class="refs">${ops.map(o => `<label class="ref ref-${REF_CLASSES[slug(o)] || 'generico'}"><input type="checkbox" value="${esc(o)}" ${(v || []).includes(o) ? 'checked' : ''}><span class="ref-img" aria-hidden="true"></span><span class="ref-nome">${esc(o)}</span></label>`).join('')}</div>`; break;
    case 'escala': { const n = Math.max(ops.length, 2), val = v ?? 0; corpo = `<div class="escala"><input type="range" id="${id}" min="0" max="${n - 1}" step="1" value="${val}" aria-valuetext="${esc(ops[val] ?? val)}"><div class="escala-rot" aria-hidden="true">${ops.map(o => `<span>${esc(o)}</span>`).join('')}</div></div>`; break; }
    case 'anexo': corpo = semAnexo ? `<p class="nota">${esc(semAnexo)}</p>` : `<label class="anexo" for="${id}"><input id="${id}" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.docx"><span>Escolher arquivos</span><small>PDF, JPG, PNG, WEBP ou DOCX</small></label>
      <ul class="anexos-lista">${anexos.filter(a => a.chave_pergunta === p.chave).map(a => `<li>${esc(a.nome)} · ${(a.tamanho / 1048576).toFixed(1)} MB <button type="button" class="lnk-btn" data-remover="${esc(a.id)}">Remover</button></li>`).join('')}</ul>`; break;
    default: corpo = '';
  }
  return `<fieldset class="q" data-campo="${esc(p.chave)}"><legend>${esc(p.rotulo)}${req}${interna}</legend>${ajuda}${corpo}</fieldset>`;
}

export function lerCampo(p, raiz) {
  const box = raiz.querySelector(`[data-campo="${CSS.escape(p.chave)}"]`);
  if (!box) return undefined;
  const comOutro = val => { if (!ehOutro(val)) return val; const t = box.querySelector(`[data-outro="${CSS.escape(val)}"] .outro-txt`)?.value.trim(); return t ? `${val}: ${t}` : val; };
  switch (p.tipo) {
    case 'escolha': { const val = box.querySelector('input:checked')?.value; return val == null ? null : comOutro(val); }
    case 'sim_nao': return box.querySelector('input:checked')?.value ?? null;
    case 'multipla': return $$('input:checked', box).map(i => comOutro(i.value));
    case 'referencias': return $$('input:checked', box).map(i => i.value);
    case 'escala': return Number(box.querySelector('input').value);
    case 'numero': { const t = box.querySelector('input').value; return t === '' ? null : Number(t); }
    case 'anexo': return undefined;
    default: return box.querySelector('input, textarea').value.trim() || null;
  }
}

export function formatar(p, v, anexos = []) {
  if (p.tipo === 'anexo') { const a = anexos.filter(x => x.chave_pergunta === p.chave); return a.length ? a.map(x => esc(x.nome)).join(', ') : '<span class="vazio">Nenhum arquivo</span>'; }
  if (vazio(v)) return '<span class="vazio">Não respondida</span>';
  if (Array.isArray(v)) return `<span class="resp-chips">${v.map(x => `<span class="resp-chip">${esc(x)}</span>`).join('')}</span>`;
  if (p.tipo === 'sim_nao') return `<span class="resp-chip">${v === 'sim' ? 'Sim' : 'Não'}</span>`;
  if (p.tipo === 'escala') return esc((p.opcoes || []).map(valorOp)[v] ?? v);
  if (p.tipo === 'data') return esc(new Date(v + 'T12:00').toLocaleDateString('pt-BR'));
  return esc(v);
}

// Liga o comportamento comum: condicionais, escala, salvamento automático com espera.
export function ligarEtapa(form, perguntas, resp, { aoMudar }) {
  const atualizar = () => {
    form.querySelectorAll('.outro-wrap').forEach(w => {
      const opc = [...w.closest('[data-campo]').querySelectorAll('input[type=radio], input[type=checkbox]')].find(i => i.value === w.dataset.outro);
      const abrir = !!opc?.checked; if (abrir && w.hidden) setTimeout(() => w.querySelector('input')?.focus(), 0); w.hidden = !abrir;
    });
    const mud = {};
    for (const p of perguntas) {
      if (p.tipo === 'anexo') continue;
      const v = lerCampo(p, form);
      if (v !== undefined && JSON.stringify(v ?? null) !== JSON.stringify(resp[p.chave] ?? null)) { resp[p.chave] = v; mud[p.chave] = v; }
      if (p.tipo === 'escala') { const r = form.querySelector(`[data-campo="${CSS.escape(p.chave)}"] input`); r?.setAttribute('aria-valuetext', (p.opcoes || []).map(valorOp)[r.value] ?? r.value); }
    }
    if (Object.keys(mud).length) aoMudar(mud);
  };
  form.addEventListener('input', atualizar);
  form.addEventListener('change', atualizar);
}
