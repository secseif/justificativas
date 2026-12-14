import { after } from 'next/server';
import { cargoRecebeResumo } from '@/lib/rotina-diaria';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { ciclo } from '@/lib/piloto';
import { gestorDaRequisicao } from '@/lib/gestor';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ok, texto } from '@/lib/http';
import { CARGOS_MFA } from '@/lib/tipos';
import { whatsappAtivo } from '@/lib/canais';
import { enviarEmailsAgendados } from '@/lib/fluxo';

export const dynamic = 'force-dynamic';

/** Quem sou eu, o que preciso concluir (termo, 2 etapas) e onde atuo */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  // Se ficou e-mail agendado de fora do expediente e agora já é horário administrativo, envia
  after(() => enviarEmailsAgendados(db, ctx.empresa, 20).then(() => undefined, (e) => console.error('agendados', e)));
  const { data: prefs } = await db
    .from('gestores')
    .select('notif_email, notif_push, notif_whatsapp, resumo_diario, telefone, senha_provisoria, foto_url')
    .eq('id', ctx.id)
    .single();
  const setorIds = [...new Set(ctx.pessoas.flatMap((p) => p.escopos.map((e) => e.setor_id)))];
  const turnoIds = [...new Set(ctx.pessoas.flatMap((p) => p.escopos.map((e) => e.turno_id).filter(Boolean)))] as string[];
  const areaIds = [...new Set(ctx.pessoas.flatMap((p) => p.escopos.map((e) => e.area_id).filter(Boolean)))] as string[];
  const [{ data: setores }, { data: turnos }, { data: areas }] = await Promise.all([
    setorIds.length ? db.from('setores').select('id, nome').in('id', setorIds) : Promise.resolve({ data: [] }),
    turnoIds.length ? db.from('turnos').select('id, nome').in('id', turnoIds) : Promise.resolve({ data: [] }),
    areaIds.length ? db.from('areas').select('id, nome').in('id', areaIds) : Promise.resolve({ data: [] }),
  ]);
  const nomeArea = (id: string | null) => (id ? (areas ?? []).find((a) => a.id === id)?.nome ?? '' : null);
  const nomeSetor = (id: string) => (setores ?? []).find((s) => s.id === id)?.nome ?? '';
  const nomeTurno = (id: string | null) => (id ? (turnos ?? []).find((t) => t.id === id)?.nome ?? '' : null);

  return ok({
    gestor: { id: ctx.id, nome: ctx.nome, email: ctx.email, cargo: ctx.cargo, cracha: ctx.cracha, ...prefs, resumo_diario: cargoRecebeResumo(ctx.cargo, prefs?.resumo_diario as boolean | null) },
    empresa: {
      id: ctx.empresa.id,
      nome: ctx.empresa.nome,
      slug: ctx.empresa.slug,
      logo_url: ctx.empresa.logo_url,
      cor_primaria: ctx.empresa.cor_primaria,
      custo_hora: ctx.empresa.custo_hora,
      recorrencia_qtd: ctx.empresa.recorrencia_qtd,
      recorrencia_dias: ctx.empresa.recorrencia_dias,
      lider_ve_anexos: ctx.empresa.lider_ve_anexos,
      recusa_ao_dp: ctx.empresa.recusa_ao_dp !== false,
      expediente: { fuso: ctx.empresa.fuso, email_horario_inicio: ctx.empresa.email_horario_inicio, email_horario_fim: ctx.empresa.email_horario_fim, email_dias: ctx.empresa.email_dias ?? null },
    },
    ciclo: ciclo(ctx.empresa),
    precisaMfa: CARGOS_MFA.includes(ctx.cargo) && ctx.empresa.exigir_mfa_gestao && ctx.aal !== 'aal2',
    mfaObrigatorio: CARGOS_MFA.includes(ctx.cargo) && ctx.empresa.exigir_mfa_gestao,
    termoPendente: ctx.termo_versao !== ctx.empresa.termo_gestor_versao,
    termo: { versao: ctx.empresa.termo_gestor_versao, texto: ctx.empresa.termo_gestor_texto },
    senhaProvisoria: !!(prefs as { senha_provisoria?: boolean } | null)?.senha_provisoria,
    atuacao: ctx.pessoas.map((p) => ({
      nome: p.nome,
      cargo: p.cargo,
      delegado: p.delegado,
      amplo: p.amplo,
      escopos: p.escopos.map((e) => ({ setor: nomeSetor(e.setor_id), setor_id: e.setor_id, area: nomeArea(e.area_id), area_id: e.area_id, turno: nomeTurno(e.turno_id) })),
    })),
    whatsappDisponivel: whatsappAtivo(),
    pushChave: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
  });
}

/** Preferências de notificação e telefone */
export async function PATCH(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  const b = await corpoJson(req);
  const mud: Record<string, unknown> = {};
  for (const k of ['notif_email', 'notif_push', 'notif_whatsapp', 'resumo_diario']) if (typeof b[k] === 'boolean') mud[k] = b[k];
  if (b.foto_url !== undefined) {
    if (b.foto_url === null || b.foto_url === '') mud.foto_url = null;
    else {
      const s = String(b.foto_url);
      if (!/^data:image\/(jpe?g|png|webp);base64,/.test(s)) return erro('Imagem inválida.');
      if (s.length > 400000) return erro('Imagem muito grande. Tente outra foto.');
      mud.foto_url = s;
    }
  }
  if (b.telefone !== undefined) {
    const tel = texto(b.telefone, 20).replace(/\D/g, '');
    if (tel && tel.length < 12) return erro('Telefone com DDI e DDD, ex.: 5565999999999.');
    mud.telefone = tel || null;
  }
  await db.from('gestores').update(mud).eq('id', r.ctx.id);
  await auditar(db, { empresaId: r.ctx.empresa.id, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'gestor.preferencias', detalhes: mud, req });
  return ok();
}

/** { acao: 'termo' } aceita o termo de confidencialidade · { acao: 'acesso' } registra login */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await gestorDaRequisicao(db, req, { ignorarMfa: true });
  if ('erro' in r) return erro(r.erro, r.status);
  const b = await corpoJson(req);
  const ator = { tipo: 'gestor' as const, id: r.ctx.id, nome: r.ctx.nome };
  if (b.acao === 'termo') {
    await db.from('gestores').update({ termo_versao: r.ctx.empresa.termo_gestor_versao, termo_aceito_em: new Date().toISOString() }).eq('id', r.ctx.id);
    await auditar(db, { empresaId: r.ctx.empresa.id, ator, acao: 'lgpd.termo_gestor_aceito', detalhes: { versao: r.ctx.empresa.termo_gestor_versao }, req });
    return ok();
  }
  if (b.acao === 'acesso') {
    await auditar(db, { empresaId: r.ctx.empresa.id, ator, acao: 'gestor.entrou', detalhes: { aal: r.ctx.aal, metodo: texto(b.metodo, 20) }, req });
    return ok();
  }
  if (b.acao === 'senha_trocada') {
    // A troca em si é feita no cliente (Supabase Auth). Aqui só baixamos a marca de senha provisória.
    await db.from('gestores').update({ senha_provisoria: false }).eq('id', r.ctx.id);
    await auditar(db, { empresaId: r.ctx.empresa.id, ator, acao: 'gestor.senha_definida', req });
    return ok();
  }
  return erro('Ação inválida.');
}
