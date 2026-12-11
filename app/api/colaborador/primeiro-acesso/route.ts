import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorSlug } from '@/lib/empresa';
import { hashPin, pinFraco, criarToken, cookieSessao } from '@/lib/sessao-colab';
import { dentroDoLimite } from '@/lib/limites';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ipDe, texto, RE_DATA } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Primeiro acesso: confirma a data de nascimento cadastrada, cria o PIN e aceita o termo LGPD */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const empresa = await empresaPorSlug(db, texto(b.slug, 40));
  if (!empresa) return erro('Empresa não encontrada.', 404);

  const cracha = texto(b.cracha, 30);
  const nascimento = texto(b.nascimento, 10);
  const pin = texto(b.pin, 6);
  const quiosque = b.quiosque === true;
  const reset = b.reset === true; // 'Esqueci meu PIN': redefine com data de nascimento conferida

  if (!(await dentroDoLimite(db, `primeiro:ip:${ipDe(req)}`, 10, 600)))
    return erro('Muitas tentativas. Aguarde alguns minutos.', 429);
  if (!(await dentroDoLimite(db, `primeiro:cracha:${empresa.id}:${cracha}`, 5, 3600)))
    return erro('Muitas tentativas para este crachá. Procure o RH.', 429);

  if (b.aceite !== true && !reset) return erro('É preciso aceitar o termo para continuar.');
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
  if (reset) {
    if (!c.pin_hash) return erro('Você ainda não tem PIN. Use "Primeiro acesso / criar PIN".', 400);
    if (!c.data_nascimento) return erro('Não há data de nascimento no seu cadastro. Peça ao RH para redefinir o seu PIN.', 403);
    if (c.data_nascimento !== nascimento) return erro('Data de nascimento não confere com o cadastro. Se estiver errada, procure o RH.', 401);
  } else if (c.pin_hash) {
    return erro('Você já criou seu PIN. Se esqueceu, use "Esqueci meu PIN".', 409);
  }

  // Data de nascimento: na criação, confere (ou a pessoa informa agora). Na redefinição já foi conferida acima.
  const informouAgora = !reset && !c.data_nascimento;
  if (!reset && informouAgora) {
    const ano = Number(nascimento.slice(0, 4));
    const anoAtual = new Date().getFullYear();
    if (ano < anoAtual - 90 || ano > anoAtual - 14) return erro('Confira a data de nascimento.');
  } else if (!reset && c.data_nascimento !== nascimento) {
    return erro('Data de nascimento não confere com o cadastro. Se estiver errada, procure o RH.', 401);
  }

  // Grava só se ninguém criou o PIN nesse meio tempo
  const campos = {
    pin_hash: await hashPin(pin),
    pin_tentativas: 0,
    pin_bloqueado_ate: null,
    ...(reset
      ? {}
      : {
          termo_versao: empresa.termo_colaborador_versao,
          termo_aceito_em: new Date().toISOString(),
          ...(informouAgora ? { data_nascimento: nascimento } : {}),
        }),
  };
  let upd = db.from('colaboradores').update(campos).eq('id', c.id);
  if (!reset) upd = upd.is('pin_hash', null); // na criação, evita corrida; na redefinição sobrescreve de propósito
  const { data: gravado } = await upd.select('id').maybeSingle();
  if (!gravado) return erro(reset ? 'Não foi possível redefinir agora. Tente de novo.' : 'Você já criou seu PIN. Se esqueceu, use "Esqueci meu PIN".', 409);

  const ator = { tipo: 'colaborador' as const, id: c.id, nome: c.nome };
  if (informouAgora)
    await auditar(db, { empresaId: empresa.id, ator, acao: 'colaborador.nascimento_informado', detalhes: { origem: 'primeiro acesso' }, req });
  await auditar(db, { empresaId: empresa.id, ator, acao: reset ? 'colaborador.pin_redefinido' : 'colaborador.pin_criado', req });
  await auditar(db, { empresaId: empresa.id, ator, acao: 'lgpd.termo_aceito', detalhes: { versao: empresa.termo_colaborador_versao }, req });

  const token = criarToken(c.id, empresa.id, quiosque);
  const res = NextResponse.json({ ok: true, token: quiosque ? token : undefined });
  if (!quiosque) res.headers.set('Set-Cookie', cookieSessao(token));
  return res;
}
