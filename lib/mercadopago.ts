import 'server-only';

/**
 * Integração mínima com o Mercado Pago (Assinaturas / preapproval).
 * Fica inerte enquanto MP_ACCESS_TOKEN não estiver configurado.
 * Variáveis:
 *   MP_ACCESS_TOKEN   - token privado da aplicação no Mercado Pago (Produção)
 *   MP_VALOR_MENSAL   - valor mensal por empresa (ex.: 149.90). Padrão 99.90
 *   MP_FREQUENCIA     - meses entre cobranças (padrão 1)
 */
export function mpConfigurado() {
  return !!process.env.MP_ACCESS_TOKEN;
}

const BASE = 'https://api.mercadopago.com';

function headers() {
  return { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' };
}

export function valorMensal() {
  const v = Number(process.env.MP_VALOR_MENSAL);
  return Number.isFinite(v) && v > 0 ? v : 99.9;
}

/** Cria uma assinatura recorrente (preapproval) e devolve o link de pagamento. */
export async function criarAssinatura(opts: {
  empresaId: string;
  empresaNome: string;
  pagadorEmail: string;
  backUrl: string;
  webhookUrl: string;
}) {
  const body = {
    reason: `Justificativas Digitais — ${opts.empresaNome}`,
    external_reference: opts.empresaId,
    payer_email: opts.pagadorEmail,
    back_url: opts.backUrl,
    notification_url: opts.webhookUrl,
    auto_recurring: {
      frequency: Math.max(1, Number(process.env.MP_FREQUENCIA) || 1),
      frequency_type: 'months',
      transaction_amount: valorMensal(),
      currency_id: 'BRL',
    },
  };
  const res = await fetch(`${BASE}/preapproval`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { id?: string; init_point?: string; message?: string };
  if (!res.ok) throw new Error(j.message || `Mercado Pago recusou (${res.status}).`);
  return { id: j.id!, initPoint: j.init_point! };
}

/** Consulta uma assinatura pelo id (usado no webhook para confirmar o status). */
export async function consultarAssinatura(id: string) {
  const res = await fetch(`${BASE}/preapproval/${id}`, { headers: headers() });
  const j = (await res.json().catch(() => ({}))) as { id?: string; status?: string; external_reference?: string };
  if (!res.ok) throw new Error(`Não foi possível consultar a assinatura (${res.status}).`);
  return j;
}
