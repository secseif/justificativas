import { randomInt } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorSlug } from '@/lib/empresa';
import { hashPin, conferirPin, pinFraco, criarToken, cookieSessao } from '@/lib/sessao-colab';
import { gestorAtivoPorCracha } from '@/lib/gestor';
import { dentroDoLimite } from '@/lib/limites';
import { auditar } from '@/lib/auditoria';
import { enviarEmail, modeloCodigoPin } from '@/lib/email';
import { corpoJson, erro, ok, ipDe, texto, RE_DATA } from '@/lib/http';

export const dynamic = 'force-dynamic';

const VALIDADE_MIN = 15;
const MAX_TENTATIVAS = 5;

/** Esconde o e-mail: joao.silva@gmail.com -> jo***@gmail.com */
function mascarar(email: string) {
  const [u, d] = email.split('@');
  if (!d) return '***';
  const ini = u.slice(0, 2);
  return `${ini}${'*'.repeat(Math.max(1, u.length - 2))}@${d}`;
}

/**
 * Redefinir PIN esquecido, com confirmação por e-mail.
 *  etapa 'pedir'  { slug, cracha }                         -> envia código de 6 dígitos ao e-mail do cadastro
 *  etapa 'trocar' { slug, cracha, codigo, nascimento, pin } -> confere e grava o novo PIN
 * Quem não tem e-mail cadastrado é orientado a procurar o RH (que redefine pelo painel).
 */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const empresa = await empresaPorSlug(db, texto(b.slug, 40));
  if (!empresa) return erro('Empresa não encontrada.', 404);
  const cracha = texto(b.cracha, 30);
  const etapa = texto(b.etapa, 10);

  if (!(await dentroDoLimite(db, `pinreset:ip:${ipDe(req)}`, 15, 600)))
    return erro('Muitas tentativas. Aguarde alguns minutos.', 429);

  const gestor = await gestorAtivoPorCracha(db, empresa.id, cracha);
  if (gestor) return NextResponse.json({ eGestor: true, nome: gestor.nome }, { status: 403 });

  const { data: c } = await db
    .from('colaboradores')
    .select('id, nome, email, data_nascimento, pin_hash, ativo, cadastro_status, pin_reset_cod_hash, pin_reset_expira, pin_reset_tentativas')
    .eq('empresa_id', empresa.id)
    .eq('cracha', cracha)
    .maybeSingle();

  if (!c || !c.ativo || c.cadastro_status !== 'aprovado')
    return erro('Crachá não encontrado. Se você é novo, faça seu cadastro ou procure o RH.', 404);

  // --- Etapa 1: pedir o código ---
  if (etapa === 'pedir') {
    if (!(await dentroDoLimite(db, `pinreset:cod:${empresa.id}:${cracha}`, 4, 1800)))
      return erro('Já enviamos códigos demais. Aguarde um pouco ou procure o RH.', 429);
    if (!c.pin_hash) return erro('Você ainda não tem PIN. Use "Primeiro acesso / criar PIN".', 400);
    const email = (c.email || '').trim();
    if (!email) return erro('Não há e-mail no seu cadastro. Procure o RH para redefinir seu PIN.', 403);

    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db
      .from('colaboradores')
      .update({
        pin_reset_cod_hash: await hashPin(codigo),
        pin_reset_expira: new Date(Date.now() + VALIDADE_MIN * 60_000).toISOString(),
        pin_reset_tentativas: 0,
      })
      .eq('id', c.id);

    const m = modeloCodigoPin(empresa, c.nome, codigo, VALIDADE_MIN);
    try {
      await enviarEmail({ empresa, to: [email], ...m });
    } catch {
      return erro('Não foi possível enviar o e-mail agora. Tente de novo em instantes ou procure o RH.', 502);
    }
    await auditar(db, { empresaId: empresa.id, ator: { tipo: 'colaborador', id: c.id, nome: c.nome }, acao: 'colaborador.pin_reset_codigo', req });
    return ok({ enviado: true, email: mascarar(email), validadeMin: VALIDADE_MIN });
  }

  // --- Etapa 2: trocar o PIN com o código ---
  if (etapa === 'trocar') {
    const codigo = texto(b.codigo, 6);
    const nascimento = texto(b.nascimento, 10);
    const pin = texto(b.pin, 6);

    if (!c.pin_reset_cod_hash || !c.pin_reset_expira || new Date(c.pin_reset_expira) < new Date())
      return erro('Código expirado. Peça um novo código.', 410);
    if ((c.pin_reset_tentativas ?? 0) >= MAX_TENTATIVAS) {
      await db.from('colaboradores').update({ pin_reset_cod_hash: null, pin_reset_expira: null }).eq('id', c.id);
      return erro('Muitas tentativas. Peça um novo código.', 429);
    }
    const certo = await conferirPin(codigo, c.pin_reset_cod_hash);
    if (!certo) {
      await db.from('colaboradores').update({ pin_reset_tentativas: (c.pin_reset_tentativas ?? 0) + 1 }).eq('id', c.id);
      return erro('Código incorreto. Confira o e-mail e tente de novo.', 401);
    }
    if (!RE_DATA.test(nascimento)) return erro('Informe a data de nascimento.');
    if (c.data_nascimento && c.data_nascimento !== nascimento)
      return erro('Data de nascimento não confere com o cadastro. Se estiver errada, procure o RH.', 401);
    const fraco = pinFraco(pin);
    if (fraco) return erro(fraco);

    await db
      .from('colaboradores')
      .update({
        pin_hash: await hashPin(pin),
        pin_tentativas: 0,
        pin_bloqueado_ate: null,
        pin_reset_cod_hash: null,
        pin_reset_expira: null,
        pin_reset_tentativas: 0,
      })
      .eq('id', c.id);

    await auditar(db, { empresaId: empresa.id, ator: { tipo: 'colaborador', id: c.id, nome: c.nome }, acao: 'colaborador.pin_redefinido', detalhes: { via: 'email' }, req });
    const token = criarToken(c.id, empresa.id, false);
    const res = NextResponse.json({ ok: true });
    res.headers.set('Set-Cookie', cookieSessao(token));
    return res;
  }

  return erro('Etapa inválida.');
}
