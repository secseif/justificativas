import { supabaseAdmin } from '@/lib/supabase-admin';
import { cronAutorizado } from '@/lib/cron';
import { reentregarPendentes } from '@/lib/webhooks';
import { continuarRotinaDiaria, limpezasGerais, prazo, prazoMs } from '@/lib/rotina-diaria';
import { alertarSaude, registrarRotina } from '@/lib/monitor';
import { erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Rotina diária: ciclo do piloto, retenção LGPD, extrato mensal, fila de e-mails, resumo diário.
 * Retomável: se o tempo acabar, a rotina de 15 min (/api/cron/emails) continua as empresas que faltaram.
 */
export async function GET(req: Request) {
  if (!cronAutorizado(req)) return erro('Não autorizado.', 401);
  const db = supabaseAdmin();
  const r = await registrarRotina('diario', async () => {
    const temTempo = prazo(prazoMs(req, 240_000));
    const webhooks = await reentregarPendentes(db).catch((e) => String(e));
    await limpezasGerais(db).catch((e) => console.error('limpezas', e));
    const dia = await continuarRotinaDiaria(db, temTempo, { resumoQualquerHora: new URL(req.url).searchParams.get('resumo_qualquer_hora') === '1' });
    // plano gratuito da Vercel: esta é a única rotina garantida; aproveita para checar a saúde
    const saude = await alertarSaude(db).then((s) => s.status, () => 'falhou');
    return { webhooks_reentregues: webhooks, ...dia, saude };
  });
  return ok(r);
}
