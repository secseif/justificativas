import { NextResponse, after } from 'next/server';
import { ciclo } from '@/lib/piloto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { colabDaRequisicao } from '@/lib/sessao-colab';
import { erro } from '@/lib/http';
import { enviarEmailsAgendados } from '@/lib/fluxo';
import { CAMPOS_HISTORICO, emAndamentoForaDoMes, historicoDoMes, mesAtual, mesesComHistorico } from '@/lib/historico-colab';

export const dynamic = 'force-dynamic';

/** Dados do colaborador logado, motivos disponíveis e histórico */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const ctx = await colabDaRequisicao(db, req);
  if (!ctx) return erro('Sessão expirada.', 401);
  const { colab, empresa } = ctx;
  // aproveita a visita: lembretes e e-mails agendados que já venceram — DEPOIS de responder,
  // para o login não esperar pelo envio (um servidor de e-mail lento travava a entrada por vários segundos)
  after(() => enviarEmailsAgendados(db, empresa, 10).then(() => undefined, (e) => console.error('agendados', e)));
  const mes = mesAtual(empresa.fuso);

  const [{ data: motivos }, hist, { data: comoGestor }, meses] = await Promise.all([
    db.from('motivos').select('nome, exige_anexo').eq('empresa_id', empresa.id).eq('ativo', true).order('ordem').order('nome'),
    ctx.quiosque
      ? db.from('justificativas').select(CAMPOS_HISTORICO).eq('colaborador_id', colab.id).order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(5).then((r) => r.data ?? [])
      : Promise.all([historicoDoMes(db, colab.id, mes), emAndamentoForaDoMes(db, colab.id, mes)]).then(([a, b]) => [...a, ...b]),
    db.from('gestores').select('nome, cargo').eq('empresa_id', empresa.id).eq('cracha', colab.cracha).eq('ativo', true).maybeSingle(),
    ctx.quiosque ? Promise.resolve([]) : mesesComHistorico(db, colab.id),
  ]);

  return NextResponse.json({
    colaborador: {
      nome: colab.nome,
      cracha: colab.cracha,
      setor: colab.setores?.nome ?? '',
      area: colab.areas?.nome ?? '',
      foto: !!colab.foto_caminho,
      turno: colab.turnos?.nome ?? '',
      turno_inicio: colab.turnos?.inicio ?? null,
      turno_fim: colab.turnos?.fim ?? null,
      intervalo_inicio: colab.turnos?.intervalo_inicio ?? null,
      intervalo_min: colab.turnos?.intervalo_min ?? null,
    },
    termoPendente: colab.termo_versao !== empresa.termo_colaborador_versao,
    termo: { versao: empresa.termo_colaborador_versao, texto: empresa.termo_colaborador_texto },
    prazoRetroativoHoras: empresa.prazo_retroativo_horas,
    motivos: motivos ?? [],
    historico: hist,
    mesAtual: mes,
    meses,
    quiosque: ctx.quiosque,
    somenteLeitura: ciclo(empresa).somenteLeitura,
    ehGestor: !!comoGestor && !ctx.quiosque,
    gestaoComo: comoGestor && !ctx.quiosque ? { nome: comoGestor.nome, cargo: comoGestor.cargo } : null,
  });
}
