import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { criarJustificativa, ErroNegocio } from '@/lib/fluxo';
import { dentroDoLimite } from '@/lib/limites';
import { corpoJson, erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Colaborador envia uma justificativa */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada. Entre novamente.', 401);
  if (ctx.colab.termo_versao !== ctx.empresa.termo_colaborador_versao) return erro('Aceite o termo atualizado para continuar.', 428);
  if (!(await dentroDoLimite(db, `enviar:${ctx.colab.id}`, 20, 3600)))
    return erro('Muitos envios em pouco tempo. Aguarde e tente novamente.', 429);
  try {
    const j = await criarJustificativa(db, ctx, await corpoJson(req), req);
    return ok({ id: j.id, modalidade: j.modalidade, exige_anexo: j.exige_anexo, niveis: j.niveis_exigidos });
  } catch (e) {
    if (e instanceof ErroNegocio)
      return e.extra ? NextResponse.json({ erro: e.message, ...e.extra }, { status: e.status }) : erro(e.message, e.status);
    console.error(e);
    return erro('Erro inesperado.', 500);
  }
}
