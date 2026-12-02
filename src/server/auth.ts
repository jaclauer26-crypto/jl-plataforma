import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Next } from 'hono';
import { type C, type Env, type Usuario, agora, novoId, sha256, tokenAleatorio, iguaisTempoConstante, falha, ip, adminsDe, auditar, texto } from './util';

const COOKIE = 'jl_sessao';
const CODIGO_MIN = 10;          // validade do código em minutos
const MAX_TENTATIVAS = 5;
const SESSAO_CLIENTE_H = 24 * 7;
const SESSAO_ADMIN_H = 12;

const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
const somarMin = (min: number) => new Date(Date.now() + min * 60000).toISOString();

async function hashCodigo(env: Env, email: string, codigo: string) {
  return sha256(`${env.SEGREDO_SESSAO}:${email.toLowerCase()}:${codigo}`);
}

async function verificarTurnstile(c: C, token: unknown) {
  if (!c.env.TURNSTILE_SECRET) return;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret: c.env.TURNSTILE_SECRET, response: String(token || ''), remoteip: ip(c) })
  });
  const d: any = await r.json();
  if (!d.success) falha(400, 'Não foi possível confirmar que você não é um robô. Tente de novo.');
}

async function enviarEmail(env: Env, para: string, codigo: string) {
  if (!env.RESEND_API_KEY) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_REMETENTE || 'jacque lauer <nao-responda@exemplo.com.br>', to: [para],
      subject: `Seu código de acesso: ${codigo}`,
      text: `Seu código de acesso à área do cliente jacque lauer Estúdio Criativo é ${codigo}.\nEle vale por ${CODIGO_MIN} minutos. Se você não pediu, ignore este e-mail.`
    })
  });
  if (!r.ok) falha(502, 'Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.');
  return true;
}

export async function pedirCodigo(c: C) {
  const b: any = await c.req.json().catch(() => ({}));
  const email = String(b.email || '').trim().toLowerCase();
  if (!emailValido(email)) falha(400, 'Informe um e-mail válido.', { email: 'Informe um e-mail válido.' });
  await verificarTurnstile(c, b.turnstile);
  const umaHora = new Date(Date.now() - 3600000).toISOString();
  const porEmail: any = await c.env.DB.prepare('SELECT COUNT(*) n FROM codigos_login WHERE email = ? AND criado_em > ?').bind(email, umaHora).first();
  const porIp: any = await c.env.DB.prepare('SELECT COUNT(*) n FROM codigos_login WHERE ip = ? AND criado_em > ?').bind(ip(c), umaHora).first();
  if (porEmail.n >= 5 || porIp.n >= 20) falha(429, 'Muitos pedidos de código. Aguarde uma hora e tente de novo.');

  const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  await c.env.DB.prepare('UPDATE codigos_login SET usado_em = ? WHERE email = ? AND usado_em IS NULL').bind(agora(), email).run();
  await c.env.DB.prepare('INSERT INTO codigos_login (id, email, hash, expira_em, ip, criado_em) VALUES (?,?,?,?,?,?)')
    .bind(novoId('cod'), email, await hashCodigo(c.env, email, codigo), somarMin(CODIGO_MIN), ip(c), agora()).run();

  const enviado = await enviarEmail(c.env, email, codigo);
  const existe = await c.env.DB.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(email).first();
  const resp: Record<string, unknown> = { ok: true, novo: !existe && !adminsDe(c.env).includes(email) };
  // Sem provedor de e-mail, só o ambiente de teste pode exibir o código na tela.
  if (!enviado) {
    const ehAdmin = adminsDe(c.env).includes(email);
    // Sem e-mail configurado: a administração entra com a chave de teste (segredo do Cloudflare), nunca com código exibido na tela.
    if (ehAdmin && c.env.CHAVE_ADMIN_TESTE) resp.chaveAdmin = true;
    else if (!ehAdmin && c.env.AMBIENTE === 'teste' && c.env.MOSTRAR_CODIGO === 'sim') resp.codigoTeste = codigo;
    else falha(503, 'O envio de e-mail ainda não está configurado.');
  }
  return c.json(resp);
}

export async function verificarCodigo(c: C) {
  const b: any = await c.req.json().catch(() => ({}));
  const email = String(b.email || '').trim().toLowerCase();
  const usaChave = !c.env.RESEND_API_KEY && !!c.env.CHAVE_ADMIN_TESTE && adminsDe(c.env).includes(email);
  const codigo = usaChave ? String(b.codigo || '').trim() : String(b.codigo || '').replace(/\D/g, '');
  if (!emailValido(email) || (!usaChave && codigo.length !== 6)) falha(400, 'Informe o e-mail e o código de 6 dígitos.');
  const reg: any = await c.env.DB.prepare('SELECT * FROM codigos_login WHERE email = ? AND usado_em IS NULL ORDER BY criado_em DESC LIMIT 1').bind(email).first();
  if (!reg || reg.expira_em < agora()) falha(400, 'Código expirado. Peça um novo código.');
  if (reg.tentativas >= MAX_TENTATIVAS) falha(429, 'Muitas tentativas. Peça um novo código.');
  const confere = usaChave
    ? iguaisTempoConstante(await sha256(codigo), await sha256(c.env.CHAVE_ADMIN_TESTE!))
    : iguaisTempoConstante(reg.hash, await hashCodigo(c.env, email, codigo));
  if (!confere) {
    await c.env.DB.prepare('UPDATE codigos_login SET tentativas = tentativas + 1 WHERE id = ?').bind(reg.id).run();
    falha(400, `Código incorreto. Restam ${MAX_TENTATIVAS - reg.tentativas - 1} tentativas.`);
  }

  const ehAdmin = adminsDe(c.env).includes(email);
  let u: any = await c.env.DB.prepare('SELECT * FROM usuarios WHERE email = ?').bind(email).first();
  if (u && !u.ativo) falha(403, 'Acesso desativado. Fale com o estúdio.');
  if (!u) {
    let clienteId: string | null = null;
    if (!ehAdmin) {
      if (b.consentimento !== true) falha(400, 'Para continuar, aceite a política de privacidade.', { consentimento: 'Aceite para continuar.' });
      const nome = texto(b.nome, 120);
      if (!nome) falha(400, 'Informe seu nome.', { nome: 'Informe seu nome.' });
      const versao: any = await c.env.DB.prepare("SELECT valor FROM configuracoes WHERE chave = 'lgpd_versao'").first();
      clienteId = novoId('cli');
      const t = agora();
      await c.env.DB.prepare('INSERT INTO clientes (id, nome, email, consentimento_em, consentimento_versao, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?)')
        .bind(clienteId, nome, email, t, JSON.parse(versao?.valor || '""'), t, t).run();
    }
    u = { id: novoId('usr'), email, nome: texto(b.nome, 120), papel: ehAdmin ? 'admin' : 'cliente', cliente_id: clienteId };
    await c.env.DB.prepare('INSERT INTO usuarios (id, email, nome, papel, cliente_id, criado_em) VALUES (?,?,?,?,?,?)').bind(u.id, email, u.nome, u.papel, clienteId, agora()).run();
  } else if (ehAdmin !== (u.papel === 'admin')) {
    // O papel acompanha a lista ADMIN_EMAILS do ambiente: remover o e-mail da lista retira o acesso administrativo.
    if (!ehAdmin && !u.cliente_id) falha(403, 'Acesso administrativo removido.');
    u.papel = ehAdmin ? 'admin' : 'cliente';
    await c.env.DB.prepare('UPDATE usuarios SET papel = ? WHERE id = ?').bind(u.papel, u.id).run();
  }

  await c.env.DB.prepare('UPDATE codigos_login SET usado_em = ? WHERE id = ?').bind(agora(), reg.id).run();
  const token = tokenAleatorio();
  const horas = u.papel === 'admin' ? SESSAO_ADMIN_H : SESSAO_CLIENTE_H;
  const sessaoId = novoId('ses');
  await c.env.DB.prepare('INSERT INTO sessoes (id, usuario_id, hash_token, expira_em, ip, agente, criado_em) VALUES (?,?,?,?,?,?,?)')
    .bind(sessaoId, u.id, await sha256(token), somarMin(horas * 60), ip(c), (c.req.header('user-agent') || '').slice(0, 200), agora()).run();
  await c.env.DB.prepare('UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?').bind(agora(), u.id).run();
  setCookie(c, COOKIE, token, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: horas * 3600 });
  c.set('usuario', u);
  await auditar(c, 'login', 'usuario', u.id);
  return c.json({ ok: true, papel: u.papel });
}

export async function sair(c: C) {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare('DELETE FROM sessoes WHERE hash_token = ?').bind(await sha256(token)).run();
  deleteCookie(c, COOKIE, { path: '/', secure: true });
  return c.json({ ok: true });
}

export async function carregarSessao(c: C, next: Next) {
  const token = getCookie(c, COOKIE);
  if (token) {
    const r: any = await c.env.DB.prepare(
      'SELECT s.id sid, s.expira_em, u.id, u.email, u.nome, u.papel, u.cliente_id, u.ativo FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.hash_token = ?'
    ).bind(await sha256(token)).first();
    if (r && r.expira_em > agora() && r.ativo) {
      const u: Usuario = { id: r.id, email: r.email, nome: r.nome, papel: r.papel, cliente_id: r.cliente_id };
      // Reconfirma o papel admin contra a lista do ambiente a cada requisição.
      if (u.papel === 'admin' && !adminsDe(c.env).includes(u.email.toLowerCase())) u.papel = 'cliente';
      c.set('usuario', u); c.set('sessaoId', r.sid);
    }
  }
  await next();
}

export async function exigirCliente(c: C, next: Next) {
  const u = c.get('usuario');
  if (!u) falha(401, 'Entre para continuar.');
  if (u.papel !== 'cliente' || !u.cliente_id) falha(403, 'Área exclusiva de clientes.');
  await next();
}

export async function exigirAdmin(c: C, next: Next) {
  const u = c.get('usuario');
  if (!u) falha(401, 'Entre para continuar.');
  if (u.papel !== 'admin') falha(403, 'Acesso restrito à administração.');
  if (c.env.ACCESS_EQUIPE && c.env.ACCESS_AUD) await validarAccess(c);
  await next();
}

/* Cloudflare Access: segunda camada opcional no painel. Valida o JWT enviado pelo Access. */
let certsCache: { em: number; chaves: Record<string, CryptoKey> } | null = null;
async function chavesAccess(equipe: string) {
  if (certsCache && Date.now() - certsCache.em < 3600000) return certsCache.chaves;
  const r = await fetch(`https://${equipe}.cloudflareaccess.com/cdn-cgi/access/certs`);
  const d: any = await r.json();
  const chaves: Record<string, CryptoKey> = {};
  for (const k of d.keys || []) chaves[k.kid] = await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  certsCache = { em: Date.now(), chaves };
  return chaves;
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), ch => ch.charCodeAt(0));
async function validarAccess(c: C) {
  const jwt = c.req.header('cf-access-jwt-assertion');
  if (!jwt) falha(403, 'Acesso ao painel exige Cloudflare Access.');
  const [h, p, s] = jwt!.split('.');
  const cab = JSON.parse(new TextDecoder().decode(b64u(h)));
  const corpo = JSON.parse(new TextDecoder().decode(b64u(p)));
  const chave = (await chavesAccess(c.env.ACCESS_EQUIPE!))[cab.kid];
  const ok = chave && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64u(s), new TextEncoder().encode(`${h}.${p}`));
  const aud = Array.isArray(corpo.aud) ? corpo.aud : [corpo.aud];
  if (!ok || !aud.includes(c.env.ACCESS_AUD) || corpo.exp * 1000 < Date.now()) falha(403, 'Sessão do Cloudflare Access inválida.');
  if (String(corpo.email || '').toLowerCase() !== c.get('usuario').email.toLowerCase()) falha(403, 'O e-mail do Access difere do e-mail da sessão.');
}
