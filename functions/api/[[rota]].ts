import app from '../../src/server/app';
import type { Env } from '../../src/server/util';

export const onRequest: PagesFunction<Env> = ctx => app.fetch(ctx.request, ctx.env, ctx as any);
