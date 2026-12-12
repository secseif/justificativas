import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { gestorDaRequisicao } from '@/lib/gestor';
import { criarJustificativa, ErroNegocio } from '@/lib/fluxo';
import { dentroDoLimite } from '@/lib/limites';
import type { ColabCtx } from '@/lib/sessao-colab';
import { corpoJson, erro, ok } from '@/lib/http';
import type { Db } from '@/lib/supabase-admin';
import type { Empresa } from '@/lib/empresa';

export const dynamic = 'force-dynamic';

const SELECT_COLAB =
  'id, nome, cracha, matricula, email, telefone, setor_id, area_id, turno_id, termo_versao, foto_caminho, empresa_id, ativo, cadastro_status, setores(nome), areas(nome), turnos(nome, inicio, fim, intervalo_min, intervalo_inicio)';

/** O cadastro de colaborador do próprio gestor (ligado pelo crachá), para ele registrar a justificativa dele pelo painel */
async function colabDoGestor(db: Db, empresa: Empresa, cracha: string | null): Promise<{ ctx: ColabCtx } | { erro: string; status: number }> {
  if (!cracha) return { erro: 'Seu acesso de gestão não tem um crachá vinculado. Peça ao administrador para vincular o seu crachá para você registrar justificativas por aqui.', status: 400 };
  const { data: c } = await db.from('colaboradores').select(SELECT_COLAB).eq('empresa_id', empresa.id).eq('cracha', cracha).maybeSingle();
  if (!c || !c.ativo) return { erro: 'Não encontramos um cadastro de colaborador ativo com o seu crachá. Peça ao administrador para conferir.', status: 404 };
  if (c.cadastro_status !== 'aprovado') return { erro: 'Seu cadastro de colaborador ainda não está aprovado.', status: 403 };
  return { ctx: { colab: c as unknown as ColabCtx['colab'], empresa, quiosque: false } };
}

/** GET: dados para o formulário (o colaborador vinculado, motivos e prazo) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const cc = await colabDoGestor(db, ctx.empresa, ctx.cracha);
  if ('erro' in cc) return erro(cc.erro, cc.status);
  const colab = cc.ctx.colab;
  const { data: motivos } = await db.from('motivos').select('nome, exige_anexo').eq('empresa_id', ctx.empresa.id).eq('ativo', true).order('ordem').order('nome');
  return ok({
    colaborador: {
      nome: colab.nome,
      cracha: colab.cracha,
      setor: colab.setores?.nome ?? '',
      turno: colab.turnos?.nome ?? '',
      turno_inicio: colab.turnos?.inicio ?? null,
      turno_fim: colab.turnos?.fim ?? null,
      intervalo_min: colab.turnos?.intervalo_min ?? null,
      intervalo_inicio: colab.turnos?.intervalo_inicio ?? null,
    },
    motivos: motivos ?? [],
    prazoRetroativoHoras: ctx.empresa.prazo_retroativo_horas,
    empresaNome: ctx.empresa.nome,
  });
}

/** POST: o gestor registra a própria justificativa (segue a mesma escada de aprovação de qualquer colaborador) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const cc = await colabDoGestor(db, ctx.empresa, ctx.cracha);
  if ('erro' in cc) return erro(cc.erro, cc.status);
  if (!(await dentroDoLimite(db, `enviar:gestor:${ctx.id}`, 20, 3600)))
    return erro('Muitos envios em pouco tempo. Aguarde e tente novamente.', 429);
  try {
    const j = await criarJustificativa(db, cc.ctx, await corpoJson(req), req);
    return ok({ id: j.id, modalidade: j.modalidade, exige_anexo: j.exige_anexo, niveis: j.niveis_exigidos });
  } catch (e) {
    if (e instanceof ErroNegocio)
      return e.extra ? NextResponse.json({ erro: e.message, ...e.extra }, { status: e.status }) : erro(e.message, e.status);
    console.error(e);
    return erro('Erro inesperado.', 500);
  }
}
