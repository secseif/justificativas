import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao, podeVer } from '@/lib/gestor';
import { auditar } from '@/lib/auditoria';
import { erro, ok, RE_DATA, RE_UUID } from '@/lib/http';
import { CARGOS_EXTRATO } from '@/lib/tipos';

export const dynamic = 'force-dynamic';

const CAMPOS =
  'id, data, tipo, setor_id, area_id, area_nome, solicitante_nivel, turno_id, turno_nome, colaborador_id, colaborador_nome, colaborador_cracha, situacao, hora_chegada, hora_saida, hora_retorno, hora_fim, horario_estimado, minutos, categoria, motivo, modalidade, canal, status, motivo_recusa, decidido_em, decidido_por_desc, criado_em, setores(nome), decisor:gestores!justificativas_decidido_por_fkey(nome, cargo), anexos(id)';

/**
 * Extrato: escopo = empresa | setor | turno | colaborador
 *   setor=<id>, turno=<id>, colaborador=<id>, de, ate, status=validas|aprovado|todas
 */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  if (!CARGOS_EXTRATO.includes(ctx.cargo)) return erro('Seu perfil não pode baixar extratos.', 403);

  const p = new URL(req.url).searchParams;
  const escopo = p.get('escopo') ?? 'setor';
  const de = p.get('de') ?? '';
  const ate = p.get('ate') ?? '';
  const status = p.get('status') ?? 'validas';
  if (!RE_DATA.test(de) || !RE_DATA.test(ate) || de > ate) return erro('Período inválido.');

  const setorId = p.get('setor');
  const turnoId = p.get('turno');
  const colabId = p.get('colaborador');
  let titulo = ctx.empresa.nome;
  let colaborador: { nome: string; cracha: string; turno: string; setor: string } | null = null;

  let q = () => {
    let x = db.from('justificativas').select(CAMPOS).eq('empresa_id', ctx.empresa.id).gte('data', de).lte('data', ate);
    if (status === 'aprovado') x = x.eq('status', 'aprovado');
    else if (status === 'todas') x = x.neq('status', 'cancelado');
    else x = x.in('status', ['pendente', 'aprovado']);
    return x.order('data').order('criado_em');
  };

  if (escopo === 'empresa') {
    if (!ctx.pessoas.some((pp) => pp.amplo)) return erro('Extrato da empresa inteira é só para RH, diretoria e administração.', 403);
    titulo = `Empresa ${ctx.empresa.nome}`;
  } else if (escopo === 'setor' || escopo === 'turno') {
    if (!setorId || !RE_UUID.test(setorId)) return erro('Escolha o setor.');
    const { data: s } = await db.from('setores').select('nome').eq('id', setorId).eq('empresa_id', ctx.empresa.id).maybeSingle();
    if (!s) return erro('Setor não encontrado.', 404);
    titulo = `Setor ${s.nome}`;
    const base = q;
    if (escopo === 'turno') {
      if (!turnoId || !RE_UUID.test(turnoId)) return erro('Escolha o turno.');
      const { data: t } = await db.from('turnos').select('nome').eq('id', turnoId).maybeSingle();
      titulo += ` · ${t?.nome ?? ''}`;
      q = () => base().eq('setor_id', setorId).eq('turno_id', turnoId);
    } else {
      q = () => base().eq('setor_id', setorId);
    }
  } else if (escopo === 'colaborador') {
    if (!colabId || !RE_UUID.test(colabId)) return erro('Colaborador inválido.');
    const { data: c } = await db
      .from('colaboradores')
      .select('nome, cracha, setor_id, turno_id, setores(nome), turnos(nome)')
      .eq('id', colabId)
      .eq('empresa_id', ctx.empresa.id)
      .maybeSingle();
    if (!c) return erro('Colaborador não encontrado.', 404);
    const cc = c as unknown as { nome: string; cracha: string; setores: { nome: string } | null; turnos: { nome: string } | null };
    colaborador = { nome: cc.nome, cracha: cc.cracha, turno: cc.turnos?.nome ?? '', setor: cc.setores?.nome ?? '' };
    titulo = `${cc.nome} · Crachá ${cc.cracha}`;
    const base = q;
    q = () => base().eq('colaborador_id', colabId);
  } else {
    return erro('Escopo inválido.');
  }

  const linhas: Record<string, unknown>[] = [];
  for (let off = 0; off < 50000; off += 1000) {
    const { data, error } = await q().range(off, off + 999);
    if (error) {
      console.error(error);
      return erro('Erro ao gerar o extrato.', 500);
    }
    linhas.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < 1000) break;
  }
  // Só o que a pessoa pode ver (mesma regra do banco)
  const visiveis = linhas.filter((l) => podeVer(ctx, l.setor_id as string, l.turno_id as string, l.area_id as string | null, (l.solicitante_nivel as number) ?? 0, l.colaborador_cracha as string));
  if (escopo !== 'empresa' && linhas.length > 0 && visiveis.length === 0) return erro('Sem permissão para esta área.', 403);

  await auditar(db, {
    empresaId: ctx.empresa.id,
    ator: { tipo: 'gestor', id: ctx.id, nome: ctx.nome },
    acao: 'extrato.gerado',
    detalhes: { escopo, setor: setorId, turno: turnoId, colaborador: colabId, de, ate, status, linhas: visiveis.length },
    req,
  });

  return ok({
    titulo,
    empresa: { nome: ctx.empresa.nome, logo_url: ctx.empresa.logo_url, cor_primaria: ctx.empresa.cor_primaria, custo_hora: ctx.empresa.custo_hora },
    colaborador,
    periodo: { de, ate },
    status,
    geradoPor: ctx.nome,
    linhas: visiveis,
  });
}
