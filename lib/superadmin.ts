import 'server-only';
import { supabaseAdmin } from './supabase-admin';

/** Dono da plataforma: e-mail em SUPERADMIN_EMAILS + login com verificação em duas etapas */
export async function superadmin(req: Request) {
  const db = supabaseAdmin();
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return { erro: 'Faça login.', status: 401 };
  const { data } = await db.auth.getUser(token);
  const email = data?.user?.email?.toLowerCase() ?? '';
  const lista = (process.env.SUPERADMIN_EMAILS ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!email || !lista.includes(email)) return { erro: 'Acesso restrito.', status: 403 };
  let aal = 'aal1';
  try {
    aal = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).aal;
  } catch {}
  if (aal !== 'aal2') return { erro: 'Confirme a verificação em duas etapas.', status: 403 };
  return { db, email };
}
