export type Contexto = {
  gestor: { id: string; nome: string; email: string; cargo: string; cracha?: string | null; foto_url?: string | null; notif_email: boolean; notif_push: boolean; notif_whatsapp: boolean; resumo_diario?: boolean; telefone: string | null };
  empresa: { id: string; nome: string; slug: string; logo_url: string | null; cor_primaria: string; custo_hora: number; recorrencia_qtd: number; recorrencia_dias: number; lider_ve_anexos: boolean; recusa_ao_dp?: boolean; expediente?: { fuso: string; email_horario_inicio: string | null; email_horario_fim: string | null; email_dias: number[] | null } };
  precisaMfa: boolean;
  mfaObrigatorio: boolean;
  termoPendente: boolean;
  senhaProvisoria?: boolean;
  termo: { versao: string; texto: string };
  atuacao: { nome: string; cargo: string; delegado: boolean; amplo: boolean; escopos: { setor: string; setor_id: string; area: string | null; area_id: string | null; turno: string | null }[] }[];
  whatsappDisponivel: boolean;
  ciclo?: { situacao: string; somenteLeitura: boolean; pilotoFim: string | null; diasRestantes: number | null; exclusaoEm: string | null };
  pushChave: string | null;
};

export type Just = {
  id: string;
  data: string;
  tipo: string;
  setor_id: string;
  area_id: string | null;
  area_nome: string | null;
  solicitante_cargo: string | null;
  turno_id: string;
  turno_nome: string;
  colaborador_id: string;
  colaborador_nome: string;
  colaborador_cracha: string;
  hora_chegada: string | null;
  situacao?: string | null;
  hora_fim?: string | null;
  horario_estimado?: boolean;
  horario_confirmado_por?: string | null;
  horario_a_informar?: boolean;
  fora_do_turno?: boolean;
  hora_saida: string | null;
  hora_retorno: string | null;
  minutos: number | null;
  categoria: string;
  motivo: string;
  motivo_sensivel: boolean;
  exige_anexo: boolean;
  modalidade: string;
  canal: string;
  status: string;
  nivel_atual: number;
  niveis_exigidos: number;
  cargos_nivel1: string[];
  cargos_nivel2: string[] | null;
  motivo_recusa: string | null;
  recusa_obs_interna?: string | null;
  email_extra_pendente?: string | null;
  decidido_em: string | null;
  decidido_por_desc: string | null;
  previsto_chegada: string | null;
  previsto_saida: string | null;
  previsto_retorno: string | null;
  email_liberar_em: string | null;
  previsto_enviado_em: string | null;
  email_oficial_em: string | null;
  confirmacao: string | null;
  confirmado_por_desc: string | null;
  confirmado_em: string | null;
  confirmacao_origem: { texto?: string; motivo_fora?: string | null } | null;
  confirmado_fora: boolean;
  ajuste_horario: boolean;
  pergunta_em: string | null;
  declaracao: string | null;
  declaracao_em: string | null;
  declaracao_horas: Record<string, string> | null;
  declaracao_origem: { texto?: string } | null;
  email_enviado: boolean;
  email_agendado: boolean;
  email_erro: string | null;
  escalado_em: string | null;
  recorrente: boolean;
  criado_em: string;
  atualizado_em?: string;
  setores: { nome: string } | null;
  decisor: { nome: string; cargo: string } | null;
  anexos: { id: string }[];
};

export const SELECT_JUST =
  'id, data, tipo, situacao, hora_fim, horario_estimado, horario_confirmado_por, horario_a_informar, fora_do_turno, setor_id, area_id, area_nome, solicitante_cargo, turno_id, turno_nome, colaborador_id, colaborador_nome, colaborador_cracha, hora_chegada, hora_saida, hora_retorno, minutos, categoria, motivo, motivo_sensivel, exige_anexo, modalidade, canal, status, nivel_atual, niveis_exigidos, cargos_nivel1, cargos_nivel2, motivo_recusa, recusa_obs_interna, email_extra_pendente, decidido_em, decidido_por_desc, previsto_chegada, previsto_saida, previsto_retorno, email_liberar_em, previsto_enviado_em, email_oficial_em, confirmacao, confirmado_por_desc, confirmado_em, confirmacao_origem, confirmado_fora, ajuste_horario, pergunta_em, declaracao, declaracao_em, declaracao_horas, declaracao_origem, email_enviado, email_agendado, email_erro, escalado_em, recorrente, criado_em, atualizado_em, setores(nome), decisor:gestores!justificativas_decidido_por_fkey(nome, cargo), anexos(id)';

export type Opcao = { id: string; nome: string };

export function cargosDaEtapa(j: Just) {
  const base = j.nivel_atual === 1 ? j.cargos_nivel1 : j.cargos_nivel2 ?? [];
  return j.escalado_em ? [...new Set([...base, 'coordenador', 'supervisor', 'gerente'])] : base;
}
