import type { Context } from 'hono';

export type Env = {
  DB: D1Database;
  ARQUIVOS?: R2Bucket;           // opcional: sem R2, anexos e backups no R2 ficam desativados
  AMBIENTE: string;               // 'teste' | 'producao'
  ADMIN_EMAILS: string;           // e-mails separados por vírgula
  SEGREDO_SESSAO: string;         // segredo longo e aleatório (secret)
  ADMIN_CODIGO_NA_TELA_ATE?: string; // AAAA-MM-DD: até essa data, no teste, a administração vê o código na tela (sem chave)
  MOSTRAR_CODIGO?: string;        // 'sim' só no ambiente de teste, sem provedor de e-mail
  RESEND_API_KEY?: string;
  EMAIL_REMETENTE?: string;
  ACCESS_EQUIPE?: string;         // ex.: jacquelauer (de jacquelauer.cloudflareaccess.com)
  ACCESS_AUD?: string;
  TURNSTILE_SECRET?: string;
  CHAVE_ADMIN_TESTE?: string;     // só no teste sem e-mail: chave longa para a administração entrar
};
export type Usuario = { id: string; email: string; nome: string | null; papel: 'admin' | 'cliente'; cliente_id: string | null };
export type Vars = { usuario: Usuario; sessaoId: string };
export type C = Context<{ Bindings: Env; Variables: Vars }>;

export const agora = () => new Date().toISOString();
export const novoId = (prefixo: string) => `${prefixo}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

export async function sha256(texto: string | ArrayBuffer): Promise<string> {
  const dados = typeof texto === 'string' ? new TextEncoder().encode(texto) : texto;
  const h = await crypto.subtle.digest('SHA-256', dados);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function tokenAleatorio(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function iguaisTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const json = (texto: string | null | undefined, padrao: any = null) => {
  if (texto == null) return padrao;
  try { return JSON.parse(texto); } catch { return padrao; }
};

export class ErroApi extends Error {
  constructor(public status: number, message: string, public campos?: Record<string, string>) { super(message); }
}
export const falha = (status: number, msg: string, campos?: Record<string, string>): never => { throw new ErroApi(status, msg, campos); };

export const ip = (c: C) => c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local';

export async function auditar(c: C, acao: string, entidade: string, entidadeId: string | null, antes?: unknown, depois?: unknown) {
  const u = c.get('usuario');
  await c.env.DB.prepare('INSERT INTO auditoria (id, usuario_id, acao, entidade, entidade_id, antes, depois, ip, criado_em) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(novoId('aud'), u?.id ?? null, acao, entidade, entidadeId, antes === undefined ? null : JSON.stringify(antes), depois === undefined ? null : JSON.stringify(depois), ip(c), agora()).run();
}

export const adminsDe = (env: Env) => (env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);

// Limpa texto livre: remove caracteres de controle e limita tamanho.
export function texto(v: unknown, max = 500): string | null {
  if (v == null) return null;
  const s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (s.length > max) falha(400, `Texto acima de ${max} caracteres.`);
  return s || null;
}

// Notificação no painel. Respeita as preferências (Configurações > Notificações). E-mail fica desligado até o ponto 3.
export async function notificar(db: D1Database, tipo: string, titulo: string, texto: string | null = null, link: string | null = null) {
  try {
    const pref: any = await db.prepare("SELECT valor FROM configuracoes WHERE chave = 'notificacoes'").first();
    if (json(pref?.valor, {})[tipo] === false) return;
    await db.prepare('INSERT INTO notificacoes (id, tipo, titulo, texto, link, criado_em) VALUES (?,?,?,?,?,?)').bind(novoId('ntf'), tipo, titulo, texto, link, agora()).run();
  } catch (e) { console.error('notificar', e); }
}

// Período de homologação: a administração entra com o código exibido na tela, como o cliente de teste.
// Só no ambiente de teste, sem provedor de e-mail, e desliga sozinho depois da data definida no wrangler.toml.
export const adminCodigoNaTela = (env: Env) => env.AMBIENTE === 'teste' && !env.RESEND_API_KEY && /^\d{4}-\d{2}-\d{2}$/.test(env.ADMIN_CODIGO_NA_TELA_ATE || '')
  // Data no horário de Brasília (UTC−3): o dia informado vale até 23h59 de Brasília.
  && new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10) <= String(env.ADMIN_CODIGO_NA_TELA_ATE);
