// Worker agendado: grava um backup diário do D1 no R2 (retenção de 30 dias) e registra sucesso ou falha no painel.
import { gravarBackup, registrarBackup } from '../../src/server/backup';
import { notificar } from '../../src/server/util';

type Env = { DB: D1Database; ARQUIVOS: R2Bucket; AMBIENTE: string };

export default {
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      try {
        const r = await gravarBackup(env.DB, env.ARQUIVOS, env.AMBIENTE);
        await registrarBackup(env.DB, 'automatico', 'ok', r.chave, r.linhas);
      } catch (e) {
        await registrarBackup(env.DB, 'automatico', 'falha', String((e as Error)?.message || e).slice(0, 300));
        await notificar(env.DB, 'backup', 'Falha no backup automático diário', 'Faça uma cópia manual em Configurações > Backup.', '#/configuracoes/backup');
      }
    })());
  }
};
