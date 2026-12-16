// Regras de negócio puras, usadas pelo navegador e pelo servidor (mesma fonte).
// O servidor sempre recalcula: o resultado do navegador é só pré-visualização.

export const ETAPA_GERAL = 'geral';
export const ETAPA_FINAL = 'final';

/* ---------------- Calculadora comercial ---------------- */
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;

export function validarCalculo(e) {
  const er = {};
  const n = (k, min, max, msg) => { if (typeof e[k] !== 'number' || !Number.isFinite(e[k]) || e[k] < min || (max != null && e[k] > max)) er[k] = msg; };
  if (!(typeof e.horas === 'number' && Number.isFinite(e.horas) && e.horas > 0 && e.horas <= 5000)) er.horas = 'Informe horas maiores que zero.';
  n('meta', 0, 100000, 'Meta não pode ser negativa.');
  n('diretos', 0, 10000000, 'Custos não podem ser negativos.');
  n('rateio', 0, 10000000, 'Rateio não pode ser negativo.');
  n('taxa', 0, 99.9, 'A taxa deve ser de 0 a 99,9%.');
  n('imprev', 0, 100, 'Use de 0 a 100%.');
  n('desc', 0, 100, 'Use de 0 a 100%.');
  n('entrada', 0, 100, 'Use de 0 a 100%.');
  n('arred', 0, 1000, 'Use de 0 a 1.000.');
  if (!Number.isInteger(e.parcelas) || e.parcelas < 1 || e.parcelas > 12) er.parcelas = 'De 1 a 12 parcelas.';
  if (e.proposto != null && !(typeof e.proposto === 'number' && Number.isFinite(e.proposto) && e.proposto > 0)) er.proposto = 'Informe um valor maior que zero.';
  if (e.modo === 'avaliar' && e.proposto == null) er.proposto = 'Informe o preço proposto para avaliar.';
  if (!['cobrar', 'avaliar'].includes(e.modo)) er.modo = 'Modo inválido.';
  return er;
}

// Fórmulas do documento mestre (percentuais convertidos em frações).
export function calcular(e) {
  const t = e.taxa / 100, ri = e.imprev / 100, d = e.desc / 100, h = e.horas;
  const custos = e.diretos + e.rateio;
  const minimo = (h * e.meta + custos) / (1 - t);
  const sugerido = minimo * (1 + ri);
  const passo = e.arred > 0 ? e.arred : 0.01;
  const comercial = e.proposto != null ? e.proposto : Math.ceil(r2(sugerido) / passo - 1e-9) * passo;
  const final = r2(comercial * (1 - d));
  const impostos = r2(final * t);
  const saldo = r2(final - impostos - custos);
  const porHora = r2(saldo / h);
  let viabilidade = 'viavel';
  if (saldo < 0 || porHora < e.meta * 0.8) viabilidade = 'inviavel'; else if (porHora < e.meta) viabilidade = 'atencao';
  const totalC = Math.round(final * 100), entC = Math.round(totalC * e.entrada / 100), restoC = totalC - entC;
  const baseC = Math.floor(restoC / e.parcelas), parcelas = [entC];
  for (let i = 0; i < e.parcelas; i++) parcelas.push(i === e.parcelas - 1 ? restoC - baseC * (e.parcelas - 1) : baseC);
  return {
    minimo: r2(minimo), sugerido: r2(sugerido), comercial: r2(comercial), desconto: r2(comercial - final), final,
    impostos, custos: r2(custos), saldo, porHora, viabilidade, abaixoMinimo: final < r2(minimo) - 0.005,
    parcelas: parcelas.map(c => c / 100)
  };
}

/* ---------------- Briefing dinâmico ---------------- */
export function vazio(v) {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}

export function avaliarCondicao(cond, respostas) {
  if (!cond || !cond.chave) return true;
  const v = respostas[cond.chave];
  switch (cond.op) {
    case 'igual': return Array.isArray(v) ? v.includes(cond.valor) : String(v ?? '') === String(cond.valor);
    case 'diferente': return Array.isArray(v) ? !v.includes(cond.valor) : String(v ?? '') !== String(cond.valor);
    case 'contem': return Array.isArray(v) ? v.includes(cond.valor) : String(v ?? '').includes(String(cond.valor));
    case 'preenchido': return !vazio(v);
    case 'vazio': return vazio(v);
    default: return true;
  }
}

// Etapas: geral, uma por categoria escolhida (na ordem do catálogo), final.
// Cada chave aparece uma única vez: na primeira etapa em que uma das suas categorias foi escolhida.
export function montarEtapas(perguntas, categoriasEscolhidas, catalogo) {
  const ordemCat = catalogo.filter(c => categoriasEscolhidas.includes(c.slug)).sort((a, b) => a.ordem - b.ordem);
  const etapas = [{ id: ETAPA_GERAL, nome: 'Sobre você', perguntas: [] },
    ...ordemCat.map(c => ({ id: c.slug, nome: c.nome, perguntas: [] })),
    { id: ETAPA_FINAL, nome: 'Anexos e observações', perguntas: [] }];
  const vistas = new Set();
  const ativas = perguntas.filter(p => p.ativa !== 0 && p.ativa !== false).sort((a, b) => a.ordem - b.ordem);
  for (const et of etapas) {
    for (const p of ativas) {
      if (vistas.has(p.chave) || !p.categorias.includes(et.id)) continue;
      vistas.add(p.chave); et.perguntas.push(p);
    }
  }
  return etapas.filter(e => e.perguntas.length);
}

export function perguntasVisiveis(etapas, respostas) {
  return etapas.flatMap(e => e.perguntas).filter(p => avaliarCondicao(p.condicao, respostas));
}

const valorOpcao = o => (typeof o === 'string' ? o : o.valor);
export const rotulosOpcoes = p => (p.opcoes || []).map(valorOpcao);

// Aceita a opção exata ou "Outra(s)/Outro(s): texto" (até 200 caracteres especificados pelo cliente).
const opcaoValida = (ops, x) => ops.includes(x) || (typeof x === 'string' && ops.some(o => /^outr[ao]s?$/i.test(String(o).trim()) && x.startsWith(`${o}: `) && x.length - o.length - 2 <= 200 && x.trim().length > o.length + 1));

export function validarResposta(p, v, { exigir = false } = {}) {
  if (vazio(v)) return exigir && p.obrigatoria ? 'Resposta obrigatória.' : null;
  const ops = rotulosOpcoes(p);
  switch (p.tipo) {
    case 'texto': case 'telefone': return typeof v === 'string' && v.length <= 500 ? null : 'Texto muito longo (máximo 500 caracteres).';
    case 'texto_longo': return typeof v === 'string' && v.length <= 5000 ? null : 'Texto muito longo (máximo 5.000 caracteres).';
    case 'email': return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254 ? null : 'Informe um e-mail válido.';
    case 'numero': return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100000 ? null : 'Informe um número válido.';
    case 'data': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? null : 'Informe uma data válida.';
    case 'escolha': return opcaoValida(ops, v) ? null : 'Opção inválida.';
    case 'multipla': return Array.isArray(v) && v.length <= 50 && v.every(x => opcaoValida(ops, x)) ? null : 'Opção inválida.';
    case 'referencias': return Array.isArray(v) && v.length <= 50 && v.every(x => ops.includes(x)) ? null : 'Opção inválida.';
    case 'sim_nao': return v === 'sim' || v === 'nao' ? null : 'Responda sim ou não.';
    case 'escala': return Number.isInteger(v) && v >= 0 && v < Math.max(ops.length, 2) ? null : 'Valor fora da escala.';
    case 'anexo': return null;
    default: return 'Tipo de pergunta desconhecido.';
  }
}

// Pontos e horas internos. Regra: pontos da pergunta × (valor da escala | 1 se "sim" | nº de itens na múltipla | 1 se preenchida),
// mais os pontos e horas da opção escolhida. Números somam horas × valor.
export function pontuar(perguntas, respostas) {
  let pontos = 0, horas = 0;
  for (const p of perguntas) {
    const v = respostas[p.chave];
    if (vazio(v) || !avaliarCondicao(p.condicao, respostas)) continue;
    let fator = 1;
    if (p.tipo === 'escala' || p.tipo === 'numero') fator = Number(v) || 0;
    else if (p.tipo === 'sim_nao') fator = v === 'sim' ? 1 : 0;
    else if (Array.isArray(v)) fator = v.length;
    pontos += (p.impacto_complexidade || 0) * fator;
    horas += (p.impacto_horas || 0) * fator;
    const sel = Array.isArray(v) ? v : [v];
    for (const o of p.opcoes || []) if (typeof o === 'object' && sel.includes(o.valor)) { pontos += o.pontos || 0; horas += o.horas || 0; }
  }
  return { pontos: Math.round(pontos), horas: r2(horas) };
}

export function classificar(pontos, limites = { media: 6, alta: 14 }) {
  return pontos >= limites.alta ? 'alta' : pontos >= limites.media ? 'media' : 'baixa';
}
