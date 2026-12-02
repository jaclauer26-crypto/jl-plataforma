import test from 'node:test';
import assert from 'node:assert/strict';
import { calcular, validarCalculo, montarEtapas, avaliarCondicao, validarResposta, pontuar, classificar } from '../public/assets/js/nucleo.js';

const base = { modo: 'cobrar', horas: 20, meta: 50, diretos: 100, rateio: 60, taxa: 6, imprev: 15, desc: 0, entrada: 50, parcelas: 1, arred: 10, proposto: null };

test('exemplo do PDF: 990 reais, 20 h, 100 de custos, 6% → 41,53/h', () => {
  const r = calcular({ ...base, modo: 'avaliar', rateio: 0, proposto: 990 });
  assert.equal(r.impostos, 59.4);
  assert.equal(r.saldo, 830.6);
  assert.equal(r.porHora, 41.53);
  assert.equal(r.viabilidade, 'atencao');
  assert.equal(r.abaixoMinimo, true);
});

test('quanto cobrar: mínimo, sugerido e arredondamento', () => {
  const r = calcular(base);
  assert.equal(r.minimo, 1234.04);      // (20×50 + 160) / 0,94
  assert.equal(r.sugerido, 1419.15);    // × 1,15
  assert.equal(r.comercial, 1420);      // arredondado para cima a 10
  assert.equal(r.porHora, 58.74);
  assert.equal(r.viabilidade, 'viavel');
});

test('desconto reduz o final e pode tornar inviável', () => {
  const r = calcular({ ...base, desc: 30 });
  assert.equal(r.final, 994);
  assert.equal(r.desconto, 426);
  assert.equal(r.viabilidade, 'inviavel');
});

test('parcelas somam o final, diferença de centavos na última', () => {
  const r = calcular({ ...base, parcelas: 3 });
  assert.deepEqual(r.parcelas, [710, 236.66, 236.66, 236.68]);
  assert.equal(Math.round(r.parcelas.reduce((a, b) => a + b, 0) * 100), Math.round(r.final * 100));
});

test('validações: horas positivas, taxa < 100%, proposto no modo avaliar', () => {
  assert.ok(validarCalculo({ ...base, horas: 0 }).horas);
  assert.ok(validarCalculo({ ...base, taxa: 100 }).taxa);
  assert.ok(validarCalculo({ ...base, desc: -1 }).desc);
  assert.ok(validarCalculo({ ...base, parcelas: 1.5 }).parcelas);
  assert.ok(validarCalculo({ ...base, modo: 'avaliar' }).proposto);
  assert.deepEqual(validarCalculo(base), {});
});

const P = [
  { chave: 'geral.nome', categorias: ['geral'], ordem: 1, tipo: 'texto', obrigatoria: 1 },
  { chave: 'site.dominio', categorias: ['sites', 'landing'], ordem: 2, tipo: 'escolha', opcoes: ['A', { valor: 'B', pontos: 2, horas: 3 }] },
  { chave: 'site.agenda', categorias: ['sites'], ordem: 3, tipo: 'sim_nao', impacto_complexidade: 2, impacto_horas: 4 },
  { chave: 'site.agenda_qual', categorias: ['sites'], ordem: 4, tipo: 'texto', condicao: { chave: 'site.agenda', op: 'igual', valor: 'sim' } },
  { chave: 'final.obs', categorias: ['final'], ordem: 5, tipo: 'texto_longo' }
];
const CAT = [{ slug: 'sites', nome: 'Sites', ordem: 1 }, { slug: 'landing', nome: 'Landing', ordem: 2 }];

test('briefing sem perguntas duplicadas entre serviços', () => {
  const et = montarEtapas(P, ['landing', 'sites'], CAT);
  assert.deepEqual(et.map(e => e.id), ['geral', 'sites', 'final']); // landing ficou sem perguntas próprias
  const chaves = et.flatMap(e => e.perguntas.map(p => p.chave));
  assert.equal(new Set(chaves).size, chaves.length);
});

test('condições e validação de respostas', () => {
  assert.equal(avaliarCondicao(P[3].condicao, { 'site.agenda': 'nao' }), false);
  assert.equal(avaliarCondicao(P[3].condicao, { 'site.agenda': 'sim' }), true);
  assert.ok(validarResposta(P[1], 'C'));
  assert.equal(validarResposta(P[1], 'B'), null);
  assert.ok(validarResposta(P[0], '', { exigir: true }));
});

test('pontuação interna e classificação', () => {
  const r = pontuar(P, { 'site.dominio': 'B', 'site.agenda': 'sim' });
  assert.deepEqual(r, { pontos: 4, horas: 7 });
  assert.equal(classificar(4), 'baixa');
  assert.equal(classificar(6), 'media');
  assert.equal(classificar(14), 'alta');
});
