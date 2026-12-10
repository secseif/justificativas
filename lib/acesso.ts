import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { enviarEmail, modeloAcessoGestao, explicarErroEmail } from './email';
import { urlApp, type Empresa } from './empresa';

/** Empresa "de fachada" para e-mails da própria plataforma (ex.: dono sem empresa) */
const PLATAFORMA = { id: '', nome: 'Justificativas Digitais', cor_primaria: '#0e5e55', logo_url: null, fuso: 'America/Cuiaba' } as unknown as Empresa;

/**
 * Convite (criar senha) ou "esqueci minha senha" da gestão, enviado PELO SISTEMA
 * (pela forma de envio da empresa: Microsoft Graph, SMTP ou Resend) — não depende do e-mail do Supabase.
 * Retorna o id do usuário de login.
 */
export async function enviarLinkAcesso(
  db: SupabaseClient,
  p: { email: string; nome?: string | null; empresa?: Empresa | null; tipo: 'convite' | 'recuperar' }
): Promise<{ userId: string | null; erro?: string; jaTinhaLogin?: boolean }> {
  const email = p.email.trim().toLowerCase();
  const redirectTo = `${urlApp()}/painel/senha`;
  // O link aponta para a NOSSA página (com o token), e o token só é usado quando a pessoa toca em "Continuar".
  // Assim o antivírus de e-mail (ex.: Links Seguros do Microsoft 365), que abre os links antes, não "gasta" o link.
  const nossoLink = (hash: string, tipo: 'invite' | 'recovery') => `${redirectTo}?k=${encodeURIComponent(hash)}&t=${tipo}`;
  let link: string | null = null;
  let userId: string | null = null;
  let jaTinhaLogin = false;

  if (p.tipo === 'convite') {
    // cria o login (sem senha) e gera o link; se já existe, manda o link de redefinir
    const r = await db.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo } });
    if (r.data?.properties?.hashed_token) {
      link = nossoLink(r.data.properties.hashed_token, 'invite');
      userId = r.data.user?.id ?? null;
    } else if (r.error && /already|registered|exists/i.test(r.error.message)) {
      jaTinhaLogin = true;
    } else if (r.error) {
      return { userId: null, erro: `Não foi possível criar o login (${r.error.message}).` };
    }
  }
  if (!link) {
    const r = await db.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
    if (r.error || !r.data?.properties?.hashed_token) return { userId: null, erro: 'Não há login para este e-mail.', jaTinhaLogin };
    link = nossoLink(r.data.properties.hashed_token, 'recovery');
    userId = r.data.user?.id ?? null;
  }

  const empresa = p.empresa ?? PLATAFORMA;
  const m = modeloAcessoGestao(empresa, p.nome ?? '', link, p.tipo === 'convite' && !jaTinhaLogin ? 'convite' : 'recuperar');
  try {
    await enviarEmail({ empresa: p.empresa ?? undefined, to: [email], ...m });
  } catch (e) {
    return { userId, erro: explicarErroEmail(e), jaTinhaLogin };
  }
  return { userId, jaTinhaLogin };
}
