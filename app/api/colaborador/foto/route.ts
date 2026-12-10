import { NextResponse } from 'next/server';
import { bloqueioEscrita } from '@/lib/piloto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { erro, corpoJson } from '@/lib/http';
import { auditar } from '@/lib/auditoria';
import { lerFoto, salvarFoto, urlsDasFotos } from '@/lib/cadastro';

export const dynamic = 'force-dynamic';

/** Link temporário da minha foto de perfil */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const cam = ctx.colab.foto_caminho;
  if (!cam) return NextResponse.json({ url: null });
  const m = await urlsDasFotos(db, [cam], 3600);
  return NextResponse.json({ url: m.get(cam) ?? null });
}

/** Trocar a foto de perfil */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) return erro(bl, 423);
  if (ctx.quiosque) return erro('Troque a foto pelo seu celular.', 403);
  const b = await corpoJson(req);
  const f = lerFoto(b.foto);
  if (!f) return erro('Escolha uma foto.');
  if ('erro' in f) return erro(f.erro);
  if (ctx.colab.foto_caminho) await db.storage.from('fotos').remove([ctx.colab.foto_caminho]);
  const caminho = await salvarFoto(db, ctx.empresa.id, ctx.colab.id, f);
  if (!caminho) return erro('Não foi possível salvar a foto.', 500);
  await db.from('colaboradores').update({ foto_caminho: caminho }).eq('id', ctx.colab.id);
  await auditar(db, { empresaId: ctx.empresa.id, ator: { tipo: 'colaborador', id: ctx.colab.id, nome: ctx.colab.nome }, acao: 'colaborador.foto_alterada', req });
  const m = await urlsDasFotos(db, [caminho], 3600);
  return NextResponse.json({ ok: true, url: m.get(caminho) ?? null });
}
