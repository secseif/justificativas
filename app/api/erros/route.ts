import { supabaseAdmin } from '@/lib/supabase-admin';
import { registrarErro } from '@/lib/monitor';
import { dentroDoLimite } from '@/lib/limites';
import { corpoJson, ipDe, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';

// Ruído comum de navegador/extensões que não é falha do sistema
const IGNORAR = [/ResizeObserver loop/i, /^Script error\.?$/i, /chrome-extension:|moz-extension:|safari-extension:/i, /Load failed$/i, /NetworkError when attempting/i, /Failed to fetch$/i, /AbortError/i];

/** Erros que acontecem no navegador (tela branca, falha de script) chegam aqui */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  if (!(await dentroDoLimite(db, `erros:${ipDe(req)}`, 20, 600))) return ok({ ignorado: true });
  const b = await corpoJson(req);
  const mensagem = texto(b.mensagem, 500);
  const pilha = texto(b.pilha, 3000);
  if (!mensagem || IGNORAR.some((r) => r.test(mensagem) || r.test(pilha ?? ''))) return ok({ ignorado: true });
  let rota = '';
  try {
    rota = new URL(String(b.pagina ?? ''), 'http://x').pathname.replace(/\/[0-9a-f-]{36}/gi, '/<id>');
  } catch {}
  let empresaId: string | null = null;
  const slug = rota.match(/^\/e\/([a-z0-9-]+)/)?.[1];
  if (slug) {
    const { data } = await db.from('empresas').select('id').eq('slug', slug).maybeSingle();
    empresaId = (data?.id as string) ?? null;
  }
  const e = Object.assign(new Error(mensagem), { stack: pilha ? `${mensagem}\n${pilha}` : undefined });
  await registrarErro(e, { origem: 'navegador', rota: `tela ${rota || '?'}`, empresaId, usuario: texto(b.navegador, 200), db });
  return ok();
}
