import { supabaseAdmin } from '@/lib/supabase-admin';
import { enviarLinkAcesso } from '@/lib/acesso';
import { empresaPorId } from '@/lib/empresa';
import { dentroDoLimite } from '@/lib/limites';
import { corpoJson, ok, erro, texto, ipDe } from '@/lib/http';

export const dynamic = 'force-dynamic';

/**
 * "Esqueci minha senha" da gestão: o link sai pelo próprio sistema, com a forma de envio da empresa.
 * A resposta é sempre a mesma (não revela se o e-mail existe).
 */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const email = texto(b.email, 200).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro('Digite um e-mail válido.');
  const resposta = ok({ mensagem: 'Se o e-mail estiver cadastrado, você vai receber em instantes um link para criar uma nova senha. Confira também o spam.' });
  const ip = ipDe(req) ?? 'sem-ip';
  if (!(await dentroDoLimite(db, `esqueci:${email}`, 3, 3600)) || !(await dentroDoLimite(db, `esqueci-ip:${ip}`, 10, 3600))) return resposta;

  const { data: g } = await db.from('gestores').select('nome, empresa_id').eq('email', email).eq('ativo', true).limit(1).maybeSingle();
  const donos = (process.env.SUPERADMIN_EMAILS ?? '').toLowerCase().split(',').map((s) => s.trim());
  if (!g && !donos.includes(email)) return resposta;
  const empresa = g ? await empresaPorId(db, g.empresa_id) : null;
  const r = await enviarLinkAcesso(db, { email, nome: g?.nome ?? null, empresa, tipo: 'recuperar' });
  if (r.erro) console.error('esqueci senha', email, r.erro);
  return resposta;
}
