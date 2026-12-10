import 'server-only';
import { createHash, randomBytes } from 'crypto';
import type { Db } from './supabase-admin';
import type { Empresa } from './empresa';
import { agoraNoFuso, diffDias, dataHoraNoFuso } from './tempo';
import { fmtData } from './tipos';
import { auditar, SISTEMA } from './auditoria';
import { enviarEmail, listaEmails, modeloFimPiloto, modeloSomenteLeitura, modeloAvisoExclusao, modeloComprovanteExclusao } from './email';

export const DIAS_AVISO_FIM = 15;
export const DIAS_SOMENTE_LEITURA = 30;
export const DIAS_AVISO_EXCLUSAO = 7;

export type Ciclo = {
  situacao: Empresa['situacao'];
  somenteLeitura: boolean;
  pilotoFim: string | null;
  diasRestantes: number | null; // do piloto
  exclusaoEm: string | null;
};

/** Situação efetiva hoje (não depende da rotina diária já ter rodado) */
export function ciclo(e: Empresa, base = new Date()): Ciclo {
  const hoje = agoraNoFuso(e.fuso, base).data;
  const situacao = e.situacao ?? 'ativa';
  const pilotoVencido = situacao === 'piloto' && !!e.piloto_fim && hoje > e.piloto_fim;
  return {
    situacao,
    somenteLeitura: situacao === 'somente_leitura' || pilotoVencido,
    pilotoFim: e.piloto_fim ?? null,
    diasRestantes: situacao === 'piloto' && e.piloto_fim ? diffDias(hoje, e.piloto_fim) : null,
    exclusaoEm: e.exclusao_em ?? null,
  };
}

export const MSG_SOMENTE_LEITURA =
  'O piloto terminou e o sistema está em modo somente leitura até a contratação da assinatura. Histórico, relatórios e exportação continuam disponíveis.';

/** Mensagem de bloqueio para qualquer escrita (null = pode escrever) */
export function bloqueioEscrita(e: Empresa): string | null {
  return ciclo(e).somenteLeitura ? MSG_SOMENTE_LEITURA : null;
}

/** Quem recebe os avisos do ciclo: administração e RH da empresa */
async function responsaveis(db: Db, e: Empresa) {
  const { data } = await db.from('gestores').select('email').eq('empresa_id', e.id).eq('ativo', true).in('cargo', ['admin', 'rh']);
  return [...new Set([...(data ?? []).map((g) => g.email.toLowerCase()), ...listaEmails(e.email_destino_padrao)])];
}

async function avisar(db: Db, e: Empresa, m: { assunto: string; html: string; texto: string }) {
  const para = await responsaveis(db, e);
  for (const x of para) await enviarEmail({ empresa: e, to: [x], ...m }).catch((err) => console.error('ciclo email', err));
  return para.length;
}

/**
 * Rotina diária do ciclo do piloto:
 *  1) aviso 15 dias antes do fim;  2) fim sem assinatura → somente leitura;
 *  3) aviso 7 dias antes da exclusão;  4) exclusão + comprovante.
 */
export async function processarCicloPiloto(db: Db, e: Empresa, base = new Date()): Promise<string | null> {
  const hoje = agoraNoFuso(e.fuso, base).data;
  const agora = base.getTime();

  if (e.situacao === 'piloto' && e.piloto_fim) {
    const dias = diffDias(hoje, e.piloto_fim);
    if (dias < 0) {
      const exclusao = new Date(agora + DIAS_SOMENTE_LEITURA * 86400000).toISOString();
      await db.from('empresas').update({ situacao: 'somente_leitura', somente_leitura_desde: new Date(agora).toISOString(), exclusao_em: exclusao }).eq('id', e.id);
      const n = await avisar(db, e, modeloSomenteLeitura(e, fmtData(exclusao.slice(0, 10))));
      await auditar(db, { empresaId: e.id, ator: SISTEMA, acao: 'plataforma.somente_leitura', detalhes: { resumo: `Piloto encerrado em ${fmtData(e.piloto_fim)}; modo somente leitura; exclusão prevista para ${fmtData(exclusao.slice(0, 10))}`, avisados: n } });
      return 'somente_leitura';
    }
    if (dias <= DIAS_AVISO_FIM && !e.aviso_fim_piloto_em) {
      const n = await avisar(db, e, modeloFimPiloto(e, dias, fmtData(e.piloto_fim)));
      await db.from('empresas').update({ aviso_fim_piloto_em: new Date(agora).toISOString() }).eq('id', e.id);
      await auditar(db, { empresaId: e.id, ator: SISTEMA, acao: 'plataforma.aviso_fim_piloto', detalhes: { resumo: `Aviso de fim do piloto (${dias} dia(s), em ${fmtData(e.piloto_fim)})`, avisados: n } });
      return 'aviso_fim';
    }
    return null;
  }

  if (e.situacao === 'somente_leitura') {
    const exclusaoEm = e.exclusao_em ? new Date(e.exclusao_em).getTime() : agora + DIAS_SOMENTE_LEITURA * 86400000;
    if (!e.exclusao_em) await db.from('empresas').update({ exclusao_em: new Date(exclusaoEm).toISOString() }).eq('id', e.id);
    if (exclusaoEm <= agora) {
      await excluirEmpresa(db, e, 'Fim do piloto sem contratação da assinatura (30 dias em modo somente leitura)');
      return 'excluida';
    }
    if (exclusaoEm - DIAS_AVISO_EXCLUSAO * 86400000 <= agora && !e.aviso_exclusao_em) {
      const quando = fmtData(new Date(exclusaoEm).toISOString().slice(0, 10));
      const n = await avisar(db, e, modeloAvisoExclusao(e, quando));
      await db.from('empresas').update({ aviso_exclusao_em: new Date(agora).toISOString() }).eq('id', e.id);
      await auditar(db, { empresaId: e.id, ator: SISTEMA, acao: 'plataforma.aviso_exclusao', detalhes: { resumo: `Aviso de exclusão dos dados em ${quando}`, avisados: n } });
      return 'aviso_exclusao';
    }
  }
  return null;
}

async function removerArquivos(db: Db, bucket: string, caminhos: string[]) {
  let n = 0;
  for (let i = 0; i < caminhos.length; i += 100) {
    const lote = caminhos.slice(i, i + 100);
    const { data, error } = await db.storage.from(bucket).remove(lote);
    if (error) console.error('remover arquivos', bucket, error.message);
    else n += data?.length ?? lote.length;
  }
  return n;
}

/** Exclui todos os dados da empresa e envia o comprovante (protocolo + contagens + código de verificação) */
export async function excluirEmpresa(db: Db, e: Empresa, motivo: string) {
  const para = await responsaveis(db, e);
  const operadores = (process.env.SUPERADMIN_EMAILS ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);

  // arquivos (comprovantes e fotos) e logins da gestão
  const [{ data: anexos }, { data: fotos }, { data: gestores }] = await Promise.all([
    db.from('anexos').select('caminho').eq('empresa_id', e.id),
    db.from('colaboradores').select('foto_caminho').eq('empresa_id', e.id).not('foto_caminho', 'is', null),
    db.from('gestores').select('user_id').eq('empresa_id', e.id).not('user_id', 'is', null),
  ]);
  let arquivos = await removerArquivos(db, 'anexos', (anexos ?? []).map((a) => a.caminho));
  arquivos += await removerArquivos(db, 'fotos', (fotos ?? []).map((f) => f.foto_caminho as string));
  // prints e fotos dos chamados de suporte da empresa
  const { data: anexosSup } = await db.from('chamado_anexos').select('caminho, chamados!inner(empresa_id)').eq('chamados.empresa_id', e.id);
  arquivos += await removerArquivos(db, 'suporte', (anexosSup ?? []).map((a) => a.caminho as string));

  const { data: contagens, error } = await db.rpc('excluir_dados_empresa', { p_empresa: e.id });
  if (error) throw new Error(`Falha ao excluir dados: ${error.message}`);
  for (const g of gestores ?? []) await db.auth.admin.deleteUser(g.user_id as string).catch(() => null);

  const quando = dataHoraNoFuso(e.fuso);
  const protocolo = `EXC-${agoraNoFuso(e.fuso).data.replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
  const c = (contagens ?? {}) as Record<string, number>;
  const linhas: [string, string][] = [
    ['Empresa', `${e.nome} (${e.slug})`],
    ['Motivo', motivo],
    ['Colaboradores', String(c.colaboradores ?? 0)],
    ['Usuários da gestão', String(c.gestores ?? 0)],
    ['Justificativas', String(c.justificativas ?? 0)],
    ['Aprovações', String(c.aprovacoes ?? 0)],
    ['Comprovantes (registros)', String(c.anexos ?? 0)],
    ['Arquivos removidos do armazenamento', String(arquivos)],
    ['Registros de auditoria', String(c.auditoria ?? 0)],
  ];
  const resumo = `${protocolo}|${e.id}|${quando}|${linhas.map(([k, v]) => `${k}=${v}`).join(';')}`;
  const hash = createHash('sha256').update(resumo).digest('hex');
  await db.from('plataforma_exclusoes').insert({
    protocolo, empresa_id: e.id, empresa_nome: e.nome, empresa_slug: e.slug, motivo, contagens: c, arquivos, resumo_hash: hash, enviado_para: [...para, ...operadores].join(', '),
  });
  const m = modeloComprovanteExclusao(e.nome, protocolo, quando, linhas, hash);
  for (const x of new Set([...para, ...operadores])) await enviarEmail({ to: [x], ...m }).catch((err) => console.error('comprovante', err));
  return { protocolo, hash, contagens: c, arquivos };
}
