// Worker agendado: grava um backup diário do D1 no R2 (retenção de 30 dias).
import { gravarBackup } from '../../src/server/backup';

type Env = { DB: D1Database; ARQUIVOS: R2Bucket; AMBIENTE: string };

export default {
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(gravarBackup(env.DB, env.ARQUIVOS, env.AMBIENTE).then(r => console.log('backup', r.chave)));
  }
};
