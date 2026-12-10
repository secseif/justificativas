import { supabaseAdmin } from '@/lib/supabase-admin';
import { autenticarApi } from '@/lib/apikey';
import { justificativaParaIntegracao } from '@/lib/webhooks';
import { erro, ok, RE_DATA, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/justificativas
 *   ?desde=AAAA-MM-DD&ate=AAAA-MM-DD   (data da ocorrência)
 *   &status=aprovado|pendente|recusado|cancelado
 *   &setor=<uuid>&nao_sincronizadas=true&pagina=0&por=500
 * Uso típico do sistema de ponto: buscar aprovadas não sincronizadas, lançar o abono
 * e confirmar em POST /api/v1/justificativas/{id}/sincronizado.
 */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const a = await autenticarApi(db, req, 'leitura');
  if ('erro' in a) return erro(a.erro, a.status);
  const p = new URL(req.url).searchParams;
  const pagina = Math.max(0, Number(p.get('pagina') ?? 0));
  const por = Math.min(1000, Math.max(1, Number(p.get('por') ?? 500)));

  let q = db
    .from('justificativas')
    .select('*, setores(nome), colaboradores(matricula)', { count: 'exact' })
    .eq('empresa_id', a.empresaId)
    .order('data')
    .order('criado_em')
    .range(pagina * por, pagina * por + por - 1);
  const desde = p.get('desde');
  const ate = p.get('ate');
  const status = p.get('status');
  const setor = p.get('setor');
  if (desde && RE_DATA.test(desde)) q = q.gte('data', desde);
  if (ate && RE_DATA.test(ate)) q = q.lte('data', ate);
  if (status && ['aprovado', 'pendente', 'recusado', 'cancelado'].includes(status)) q = q.eq('status', status);
  if (setor && RE_UUID.test(setor)) q = q.eq('setor_id', setor);
  if (p.get('nao_sincronizadas') === 'true') q = q.is('sincronizado_ponto_em', null);

  const { data, count, error } = await q;
  if (error) return erro('Erro na consulta.', 500);
  const itens = (data ?? []).map((j) =>
    ({
      ...justificativaParaIntegracao(j, {
        setor: (j.setores as { nome: string } | null)?.nome,
        matricula: (j.colaboradores as { matricula: string | null } | null)?.matricula,
        motivoSensivel: j.motivo_sensivel,
      }),
      sincronizado_ponto_em: j.sincronizado_ponto_em,
    })
  );
  return ok({ itens, total: count ?? 0, pagina, por });
}
