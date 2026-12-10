import { supabaseAdmin } from '@/lib/supabase-admin';
import { RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Logo da empresa (pública: aparece no app, no painel e nos e-mails) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RE_UUID.test(id)) return new Response('Não encontrado', { status: 404 });
  const { data } = await supabaseAdmin().from('empresas_logo').select('mime, dados').eq('empresa_id', id).maybeSingle();
  if (!data) return new Response('Não encontrado', { status: 404 });
  return new Response(Buffer.from(data.dados, 'base64'), {
    headers: {
      'Content-Type': data.mime,
      // o endereço muda a cada troca (?v=...), então pode ficar em cache por bastante tempo
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
