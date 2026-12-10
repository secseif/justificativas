import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { gestorDaRequisicao, pessoaCobre } from '@/lib/gestor';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';
import { CARGOS_VALIDAM, urlsDasFotos, avisarCadastroDecidido } from '@/lib/cadastro';
import { dispararEvento } from '@/lib/webhooks';

export const dynamic = 'force-dynamic';

type Pend = {
  id: string; nome: string; cracha: string; email: string | null; telefone: string | null; data_nascimento: string | null;
  setor_id: string; area_id: string | null; turno_id: string; foto_caminho: string | null; criado_em: string;
  setores: { nome: string } | null; areas: { nome: string } | null; turnos: { nome: string } | null;
};

/** Cadastros feitos pelos próprios colaboradores aguardando validação (só os da minha área) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const { data } = await db
    .from('colaboradores')
    .select('id, nome, cracha, email, telefone, data_nascimento, setor_id, area_id, turno_id, foto_caminho, criado_em, setores(nome), areas(nome), turnos(nome)')
    .eq('empresa_id', ctx.empresa.id)
    .eq('cadastro_status', 'pendente')
    .order('criado_em')
    .limit(200);
  const minhas = ((data ?? []) as unknown as Pend[]).filter((c) =>
    ctx.pessoas.some((p) => CARGOS_VALIDAM.includes(p.cargo) && pessoaCobre(p, c.setor_id, c.turno_id, c.area_id))
  );
  const fotos = await urlsDasFotos(db, minhas.map((c) => c.foto_caminho ?? ''));
  return ok({
    cadastros: minhas.map((c) => ({
      id: c.id, nome: c.nome, cracha: c.cracha, email: c.email, telefone: c.telefone, nascimento: c.data_nascimento,
      setor: c.setores?.nome ?? '', area: c.areas?.nome ?? null, turno: c.turnos?.nome ?? '', criado_em: c.criado_em,
      foto: c.foto_caminho ? fotos.get(c.foto_caminho) ?? null : null,
    })),
  });
}

/** Aprova ou recusa um cadastro */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) return erro(bl, 423);
  const b = await corpoJson(req);
  const id = texto(b.id, 40);
  const decisao = b.decisao === 'aprovado' ? 'aprovado' : b.decisao === 'recusado' ? 'recusado' : null;
  const motivo = texto(b.motivo, 300) || null;
  if (!RE_UUID.test(id) || !decisao) return erro('Dados inválidos.');
  if (decisao === 'recusado' && !motivo) return erro('Informe o motivo da recusa.');

  const { data: c } = await db
    .from('colaboradores')
    .select('id, nome, cracha, email, setor_id, area_id, turno_id, cadastro_status, foto_caminho')
    .eq('id', id)
    .eq('empresa_id', ctx.empresa.id)
    .maybeSingle();
  if (!c) return erro('Cadastro não encontrado.', 404);
  const pode = ctx.pessoas.some((p) => CARGOS_VALIDAM.includes(p.cargo) && pessoaCobre(p, c.setor_id, c.turno_id, c.area_id));
  if (!pode) return erro('Este cadastro não é da sua área.', 403);

  // Só decide se ainda estiver pendente (evita dupla decisão).
  // Recusa apaga o cadastro (fica o registro na auditoria): a pessoa pode se cadastrar de novo com os dados certos.
  let feito: { id: string } | null = null;
  if (decisao === 'aprovado') {
    ({ data: feito } = await db
      .from('colaboradores')
      .update({ cadastro_status: 'aprovado', cadastro_motivo_recusa: null, validado_por: ctx.id, validado_em: new Date().toISOString() })
      .eq('id', id)
      .eq('cadastro_status', 'pendente')
      .select('id')
      .maybeSingle());
  } else {
    ({ data: feito } = await db.from('colaboradores').delete().eq('id', id).eq('cadastro_status', 'pendente').select('id').maybeSingle());
    if (feito && c.foto_caminho) await db.storage.from('fotos').remove([c.foto_caminho]);
  }
  if (!feito) return erro('Este cadastro já foi decidido por outra pessoa.', 409);

  await auditar(db, {
    empresaId: ctx.empresa.id,
    ator: { tipo: 'gestor', id: ctx.id, nome: ctx.nome },
    acao: decisao === 'aprovado' ? 'colaborador.cadastro_aprovado' : 'colaborador.cadastro_recusado',
    entidade: 'colaborador',
    entidadeId: id,
    detalhes: { cracha: c.cracha, nome: c.nome, motivo },
    req,
  });
  await avisarCadastroDecidido(ctx.empresa, c, decisao === 'aprovado', motivo);
  await dispararEvento(db, ctx.empresa.id, 'colaborador.validado', { id, nome: c.nome, cracha: c.cracha, status: decisao }).catch(() => null);
  return ok({ status: decisao });
}
