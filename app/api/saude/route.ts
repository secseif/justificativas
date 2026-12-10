import { NextResponse } from 'next/server';
import { verificarSaude } from '@/lib/monitor';
import { iguais } from '@/lib/http';

export const dynamic = 'force-dynamic';

/**
 * Para monitoramento externo (UptimeRobot, Better Stack...).
 * - Sem token: só o resumo. HTTP 200 = funcionando; 503 = há problema que exige ação.
 * - Com ?token=SAUDE_TOKEN (ou cabeçalho Authorization: Bearer SAUDE_TOKEN): lista todas as verificações.
 */
export async function GET(req: Request) {
  const h = { 'Cache-Control': 'no-store' };
  try {
    const s = await verificarSaude();
    const tokenEnv = process.env.SAUDE_TOKEN;
    const url = new URL(req.url);
    const dado = url.searchParams.get('token') || req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
    const detalhado = !!tokenEnv && !!dado && iguais(dado, tokenEnv);
    const banco = s.verificacoes.find((v) => v.id === 'banco');
    const corpo = detalhado
      ? s
      : {
          status: s.status,
          banco: banco?.nivel === 'erro' ? 'indisponivel' : 'ok',
          ms: s.ms,
          problemas: s.verificacoes.filter((v) => v.nivel === 'erro').map((v) => v.nome),
          verificado_em: s.verificado_em,
        };
    return NextResponse.json(corpo, { status: s.status === 'erro' ? 503 : 200, headers: h });
  } catch {
    return NextResponse.json({ status: 'erro', banco: 'indisponivel' }, { status: 503, headers: h });
  }
}
