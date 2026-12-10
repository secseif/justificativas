// Horário administrativo da empresa (para o cartão dizer quando o e-mail agendado sai)
import { proximoExpediente } from '@/lib/tempo';

export type Expediente = { fuso: string; email_horario_inicio: string | null; email_horario_fim: string | null; email_dias: number[] | null };
let atual: Expediente | null = null;

export function definirExpediente(e: Expediente | null | undefined) {
  atual = e ?? null;
}

/** "amanhã (segunda-feira, 28/09) às 07:05", ou null se não souber */
export function quandoSaiEmail(): string | null {
  return atual ? proximoExpediente(atual) : null;
}
