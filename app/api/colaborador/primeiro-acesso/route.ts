import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorSlug } from '@/lib/empresa';
import { hashPin, pinFraco, criarToken, cookieSessao } from '@/lib/sessao-colab';
import { gestorAtivoPorCracha } from '@/lib/gestor';
import { dentroDoLimite } from '@/lib/limites';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ipDe, texto, RE_DATA } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Primeiro acesso: confirma a data de nascimento cadastrada, cria o PIN e aceita o termo LGPD.
 *  (Redefinir PIN esquecido fica em /api/colaborador/redefinir-pin, com código por e-mail.) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const empresa = await empresaPorSlug(db, texto(b.slug, 40));
  if (!empresa) return erro('Empresa não encontrada.', 404);

  const cracha = texto(b.cracha, 30);
  const nascimento = texto(b.nascimento, 10);
  const pin = texto(b.pin, 6);
  const quiosque = b.quiosque === true;

  if (!(await dentroDoLimite(db, `primeiro:ip:${ipDe(req)}`, 10, 600)))
    return erro('Muitas tentativas. Aguarde alguns minutos.', 429);
  if (!(await dentroDoLimite(db, `primeiro:cracha:${empresa.id}:${cracha}`, 5, 3600)))
    return erro('Muitas tentativas para este crachá. Procure o RH.', 429);

  const gestor = await gestorAtivoPorCracha(db, empresa.id, cracha);
  if (gestor) return NextResponse.json({ eGestor: true, nome: gestor.nome }, { status: 403 });

  if (b.aceite !== true) return erro('É preciso aceitar o termo para continuar.');
  if (!RE_DATA.test(nascimento)) return erro('Informe a data de nascimento.');
  const fraco = pinFraco(pin);
  if (fraco) return erro(fraco);

  const { data: c } = await db
    .from('colaboradores')
    .select('id, nome, data_nascimento, pin_hash, ativo, cadastro_status')
    .eq('empresa_id', empresa.id)
    .eq('cracha', cracha)
    .maybeSingle();

  if (!c || !c.ativo) return NextResponse.json({ erro: 'Crachá não encontrado. Se você é novo, faça seu cadastro.', semCadastro: true }, { status: 404 });
  if (c.cadastro_status !== 'aprovado') return erro('Seu cadastro está aguardando validação da liderança.', 403);
  if (c.pin_hash) return erro('Você já criou seu PIN. Se esqueceu, use "Esqueci meu PIN".', 409);

  // Data de nascimento: se o RH já cadastrou, precisa conferir; se não, a pessoa informa agora
  const informouAgora = !c.data_nascimento;
  if (informouAgora) {
    const ano = Number(nascimento.slice(0, 4));
    const anoAtual = new Date().getFullYear();
    if (ano < anoAtual - 90 || ano > anoAtual - 14) return erro('Confira a data de nascimento.');
  } else if (c.data_nascimento !== nascimento) {
    return erro('Data de nascimento não confere com o cadastro. Se estiver errada, procure o RH.', 401);
  }

  // Grava só se ninguém criou o PIN nesse meio tempo
  const { data: gravado } = await db
    .from('colaboradores')
    .update({
      pin_hash: await hashPin(pin),
      pin_tentativas: 0,
      pin_bloqueado_ate: null,
      termo_versao: empresa.termo_colaborador_versao,
      termo_aceito_em: new Date().toISOString(),
      ...(informouAgora ? { data_nascimento: nascimento } : {}),
    })
    .eq('id', c.id)
    .is('pin_hash', null)
    .select('id')
    .maybeSingle();
  if (!gravado) return erro('Você já criou seu PIN. Se esqueceu, use "Esqueci meu PIN".', 409);

  const ator = { tipo: 'colaborador' as const, id: c.id, nome: c.nome };
  if (informouAgora)
    await auditar(db, { empresaId: empresa.id, ator, acao: 'colaborador.nascimento_informado', detalhes: { origem: 'primeiro acesso' }, req });
  await auditar(db, { empresaId: empresa.id, ator, acao: 'colaborador.pin_criado', req });
  await auditar(db, { empresaId: empresa.id, ator, acao: 'lgpd.termo_aceito', detalhes: { versao: empresa.termo_colaborador_versao }, req });

  const token = criarToken(c.id, empresa.id, quiosque);
  const res = NextResponse.json({ ok: true, token: quiosque ? token : undefined });
  if (!quiosque) res.headers.set('Set-Cookie', cookieSessao(token));
  return res;
}
