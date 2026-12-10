import { supabaseAdmin } from '@/lib/supabase-admin';
import { cronAutorizado } from '@/lib/cron';
import { enviarEmailsAgendados } from '@/lib/fluxo';
import { continuarRotinaDiaria, prazo, prazoMs } from '@/lib/rotina-diaria';
import { alertarSaude, registrarRotina } from '@/lib/monitor';
import { agoraNoFuso } from '@/lib/tempo';
import type { Empresa } from '@/lib/empresa';
import { erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * A cada 15 min (agendador do Supabase): fila de e-mails/perguntas/lembretes de todas as empresas,
 * continuação da rotina diária (empresas que ficaram para trás) e verificação de saúde com alerta.
 * Tem orçamento de tempo: o que não couber fica para a próxima rodada, começando por quem esperou mais.
 */
export async function GET(req: Request) {
  if (!cronAutorizado(req)) return erro('Não autorizado.', 401);
  const db = supabaseAdmin();
  const r = await registrarRotina('emails', async () => {
    const temTempo = prazo(prazoMs(req, 45_000));
    const { data: empresas } = await db.from('empresas').select('*').eq('ativo', true);
    // ordem variável: se faltar tempo, a próxima rodada não começa sempre pelas mesmas
    const lista = ((empresas ?? []) as Empresa[]).sort(() => Math.random() - 0.5);
    let enviados = 0;
    let adiadas = 0;
    for (const e of lista) {
      if (!temTempo()) {
        adiadas++;
        continue;
      }
      enviados += await enviarEmailsAgendados(db, e, 200).catch((x) => (console.error('agendados', e.slug, x), 0));
    }
    // rotina diária: continua as empresas que faltaram (só depois que a rotina do dia começou, há menos de 20 h)
    let diaria = null;
    const { data: exec } = await db.from('rotinas_execucoes').select('ultima_inicio').eq('rotina', 'diario').maybeSingle();
    const comecouHa = exec?.ultima_inicio ? Date.now() - new Date(exec.ultima_inicio as string).getTime() : Infinity;
    if (comecouHa < 20 * 3600_000 && temTempo()) {
      const faltando = lista.some((e) => !e.rotina_diaria_em || e.rotina_diaria_em < agoraNoFuso(e.fuso).data);
      if (faltando) diaria = await continuarRotinaDiaria(db, temTempo);
    }
    const saude = await alertarSaude(db).then((s) => s.status, (x) => (console.error('saude', x), 'falhou'));
    return { enviados, empresas_adiadas: adiadas, rotina_diaria: diaria, saude };
  });
  return ok(r);
}
