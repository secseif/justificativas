// Faixa "próximo passo" no topo de cada cartão: o gestor bate o olho e sabe o que falta
import { CARGOS } from '@/lib/tipos';
import { cargosDaEtapa, type Just } from './tipos';
import { gestaoPodeConfirmar } from './ConfirmarDia';
import { quandoSaiEmail } from './expediente';

export type Cor = 'vermelho' | 'amarelo' | 'azul' | 'verde' | 'cinza';
export type Passo = { cor: Cor; titulo: string; texto?: string };

/** "segunda-feira, 28/09 às 07:05" */
export function quandoLongo(iso: string) {
  const d = new Date(iso);
  const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${dia} às ${hora}`;
}
const curto = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');

/** O dia da confirmação chegou (a gestão já pode/precisa confirmar)? */
export function confirmacaoChegou(j: Just, agora = Date.now()) {
  return gestaoPodeConfirmar(j) && j.status === 'aprovado' && (!!j.declaracao || (!!j.pergunta_em && new Date(j.pergunta_em).getTime() <= agora));
}

export function proximoPasso(j: Just, possoAgir: boolean, agora = Date.now()): Passo {
  if (j.status === 'pendente') {
    const etapa = j.niveis_exigidos > 1 ? ` (etapa ${j.nivel_atual} de ${j.niveis_exigidos})` : '';
    if (possoAgir) {
      const oque = j.horario_estimado && !j.horario_confirmado_por ? 'conferir o horário e aprovar' : j.ajuste_horario ? 'revalidar o ajuste de horário' : `aprovar ou recusar${etapa}`;
      return { cor: 'vermelho', titulo: 'Precisa de você', texto: `${oque}${j.escalado_em ? ' · parada há mais de um dia' : ''}` };
    }
    return { cor: 'cinza', titulo: 'Aguardando aprovação', texto: cargosDaEtapa(j).map((c) => CARGOS[c] ?? c).join(', ') };
  }
  if (j.status === 'recusado') {
    return { cor: 'cinza', titulo: 'Recusado', texto: j.email_extra_pendente ? `e-mail ao DP sai ${quandoSaiEmail() ?? 'no horário administrativo'}` : undefined };
  }
  if (j.status === 'cancelado') return { cor: 'cinza', titulo: 'Cancelado', texto: j.confirmacao === 'compareceu' ? 'o colaborador veio trabalhar; nada foi para o RH' : undefined };
  // aprovado
  if (!j.email_enviado && j.email_erro) return { cor: 'vermelho', titulo: 'Precisa de você', texto: 'o e-mail ao RH falhou; toque em "Reenviar e-mail"' };
  if (j.modalidade === 'antecipada' && !j.email_enviado && (!j.confirmacao || j.confirmacao === 'nao_confirmada')) {
    if (confirmacaoChegou(j, agora))
      return { cor: 'vermelho', titulo: 'Precisa de você', texto: j.declaracao ? 'o colaborador informou como foi: confira e confirme para enviar ao RH' : 'confirme o que aconteceu para enviar ao RH' };
    if (j.horario_a_informar && !j.hora_chegada)
      return { cor: 'amarelo', titulo: 'Aguardando o colaborador', texto: `ele informa o horário ao chegar${j.pergunta_em ? `; se não informar, você confirma em ${curto(j.pergunta_em)}` : ''}` };
    return { cor: 'amarelo', titulo: 'Aguardando o dia', texto: j.pergunta_em ? `você confirma em ${curto(j.pergunta_em)}` : 'a confirmação é pedida no dia' };
  }
  if (j.email_enviado) return { cor: 'verde', titulo: 'Concluído', texto: j.email_oficial_em ? `e-mail enviado ao RH em ${curto(j.email_oficial_em)}` : 'e-mail enviado ao RH' };
  if (j.email_agendado) {
    const futuro = j.email_liberar_em && new Date(j.email_liberar_em).getTime() > agora;
    return { cor: 'azul', titulo: 'E-mail agendado', texto: `sai ${futuro ? quandoLongo(j.email_liberar_em!) : quandoSaiEmail() ?? 'no horário administrativo'}` };
  }
  return { cor: 'azul', titulo: 'Aprovado', texto: 'aguardando o envio do e-mail ao RH' };
}
