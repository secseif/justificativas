import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorSlug } from '@/lib/empresa';
import { conferirPin, criarToken, cookieSessao } from '@/lib/sessao-colab';
import { gestorAtivoPorCracha } from '@/lib/gestor';
import { dentroDoLimite } from '@/lib/limites';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ipDe, texto } from '@/lib/http';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const MAX_TENTATIVAS = 5;
const BLOQUEIO_MIN = 15;

export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const empresa = await empresaPorSlug(db, texto(b.slug, 40));
  if (!empresa) return erro('Empresa não encontrada.', 404);
  const cracha = texto(b.cracha, 30);
  const pin = texto(b.pin, 6);
  const quiosque = b.quiosque === true;

  if (!(await dentroDoLimite(db, `entrar:ip:${ipDe(req)}`, 30, 300)))
    return erro('Muitas tentativas deste aparelho. Aguarde alguns minutos.', 429);

  // Quem é da gestão entra pelo painel (e-mail e senha), não pelo app do colaborador
  const gestor = await gestorAtivoPorCracha(db, empresa.id, cracha);
  if (gestor) return NextResponse.json({ eGestor: true, nome: gestor.nome }, { status: 403 });

  const { data: c } = await db
    .from('colaboradores')
    .select('id, nome, pin_hash, pin_tentativas, pin_bloqueado_ate, ativo, cadastro_status, cadastro_motivo_recusa')
    .eq('empresa_id', empresa.id)
    .eq('cracha', cracha)
    .maybeSingle();

  // Mensagem genérica para não revelar quais crachás existem
  const falha = () => erro('Crachá ou PIN incorretos.', 401);
  if (!c || !c.ativo) return falha();
  if (!c.pin_hash) return NextResponse.json({ primeiroAcesso: true }, { status: 409 });
  if (c.pin_bloqueado_ate && new Date(c.pin_bloqueado_ate) > new Date())
    return erro(`PIN bloqueado por excesso de tentativas. Tente após ${new Date(c.pin_bloqueado_ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: empresa.fuso })} ou peça ao RH para redefinir.`, 423);

  if (!(await conferirPin(pin, c.pin_hash))) {
    const t = c.pin_tentativas + 1;
    const bloquear = t >= MAX_TENTATIVAS;
    await db
      .from('colaboradores')
      .update({
        pin_tentativas: bloquear ? 0 : t,
        pin_bloqueado_ate: bloquear ? new Date(Date.now() + BLOQUEIO_MIN * 60000).toISOString() : null,
      })
      .eq('id', c.id);
    await auditar(db, { empresaId: empresa.id, ator: { tipo: 'colaborador', id: c.id, nome: c.nome }, acao: bloquear ? 'colaborador.pin_bloqueado' : 'colaborador.pin_incorreto', req });
    return bloquear ? erro(`PIN bloqueado por ${BLOQUEIO_MIN} minutos após ${MAX_TENTATIVAS} tentativas.`, 423) : falha();
  }

  await db.from('colaboradores').update({ pin_tentativas: 0, pin_bloqueado_ate: null }).eq('id', c.id);

  // Autocadastro: só entra depois que a liderança/RH validar
  if (c.cadastro_status === 'pendente')
    return NextResponse.json({ erro: 'Seu cadastro foi recebido e está aguardando a validação da sua liderança. Você será avisado por e-mail.', cadastroPendente: true }, { status: 403 });
  if (c.cadastro_status === 'recusado')
    return erro(`Seu cadastro não foi aprovado${c.cadastro_motivo_recusa ? `: ${c.cadastro_motivo_recusa}` : '.'} Procure o RH.`, 403);
  await auditar(db, { empresaId: empresa.id, ator: { tipo: 'colaborador', id: c.id, nome: c.nome }, acao: quiosque ? 'colaborador.entrou_quiosque' : 'colaborador.entrou', req });

  const token = criarToken(c.id, empresa.id, quiosque);
  const res = NextResponse.json({ ok: true, token: quiosque ? token : undefined });
  if (!quiosque) res.headers.set('Set-Cookie', cookieSessao(token));
  return res;
}
