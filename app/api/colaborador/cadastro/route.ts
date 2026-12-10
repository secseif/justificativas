import { NextResponse } from 'next/server';
import { bloqueioEscrita } from '@/lib/piloto';
import { supabaseAdmin, type Db } from '@/lib/supabase-admin';
import { empresaPorSlug, type Empresa } from '@/lib/empresa';
import { hashPin, pinFraco } from '@/lib/sessao-colab';
import { dentroDoLimite } from '@/lib/limites';
import { auditar } from '@/lib/auditoria';
import { corpoJson, erro, ipDe, iguais, texto, RE_DATA, RE_UUID } from '@/lib/http';
import { lerFoto, salvarFoto, avisarCadastroPendente, normalizarWhatsapp } from '@/lib/cadastro';
import { dispararEvento } from '@/lib/webhooks';

export const dynamic = 'force-dynamic';

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function conferirCodigo(db: Db, req: Request, empresa: Empresa, codigo: string) {
  if (!(await dentroDoLimite(db, `cadastro:codigo:${ipDe(req)}`, 60, 3600)))
    return erro('Muitas tentativas. Aguarde e tente mais tarde.', 429);
  if (empresa.autocadastro_ativo === false) return erro('O autocadastro está desligado nesta empresa. Procure o RH.', 403);
  const certo = (empresa.codigo_cadastro ?? '').toUpperCase();
  if (!certo || !iguais(codigo.toUpperCase(), certo)) return erro('Código da empresa incorreto. Peça o código à sua liderança ou ao RH.', 401);
  return null;
}

async function opcoes(db: Db, empresaId: string) {
  const [{ data: setores }, { data: areas }, { data: turnos }] = await Promise.all([
    db.from('setores').select('id, nome').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
    db.from('areas').select('id, nome, setor_id').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
    db.from('turnos').select('id, nome, inicio, fim').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
  ]);
  return {
    setores: (setores ?? []).map((s) => ({ ...s, areas: (areas ?? []).filter((a) => a.setor_id === s.id).map(({ id, nome }) => ({ id, nome })) })),
    turnos: turnos ?? [],
  };
}

/** Confere o código da empresa e devolve setores (com áreas) e turnos para o formulário */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const p = new URL(req.url).searchParams;
  const empresa = await empresaPorSlug(db, texto(p.get('slug'), 40));
  if (!empresa) return erro('Empresa não encontrada.', 404);
  const falha = await conferirCodigo(db, req, empresa, texto(p.get('codigo'), 20));
  if (falha) return falha;
  return NextResponse.json({ ok: true, ...(await opcoes(db, empresa.id)) });
}

/** Autocadastro: fica "pendente" até a liderança (ou o RH) validar */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const empresa = await empresaPorSlug(db, texto(b.slug, 40));
  if (!empresa) return erro('Empresa não encontrada.', 404);
  const bl = bloqueioEscrita(empresa);
  if (bl) return erro('Novos cadastros estão suspensos: ' + bl, 423);
  const falha = await conferirCodigo(db, req, empresa, texto(b.codigo, 20));
  if (falha) return falha;
  if (!(await dentroDoLimite(db, `cadastro:ip:${ipDe(req)}`, 40, 3600)))
    return erro('Muitos cadastros feitos deste aparelho. Tente mais tarde ou procure o RH.', 429);

  const nome = texto(b.nome, 120).replace(/\s+/g, ' ');
  const cracha = texto(b.cracha, 30).replace(/\s/g, '');
  const setorId = texto(b.setor_id, 40);
  const areaId = texto(b.area_id, 40) || null;
  const turnoId = texto(b.turno_id, 40);
  const nascimento = texto(b.nascimento, 10);
  const pin = texto(b.pin, 6);
  const email = texto(b.email, 160).toLowerCase() || null;
  const whatsBruto = texto(b.whatsapp, 30);

  if (nome.length < 5 || !nome.includes(' ')) return erro('Informe seu nome completo.');
  if (!/^[A-Za-z0-9.\-]{2,30}$/.test(cracha)) return erro('Crachá inválido.');
  if (!RE_UUID.test(setorId)) return erro('Escolha seu setor.');
  if (areaId && !RE_UUID.test(areaId)) return erro('Área inválida.');
  if (!RE_UUID.test(turnoId)) return erro('Escolha seu turno.');
  if (!RE_DATA.test(nascimento)) return erro('Informe a data de nascimento.');
  const ano = Number(nascimento.slice(0, 4));
  const anoAtual = new Date().getFullYear();
  if (ano < anoAtual - 90 || ano > anoAtual - 14) return erro('Confira a data de nascimento.');
  const fraco = pinFraco(pin);
  if (fraco) return erro(fraco);
  if (email && !RE_EMAIL.test(email)) return erro('E-mail inválido.');
  const telefone = whatsBruto ? normalizarWhatsapp(whatsBruto) : null;
  if (telefone === undefined) return erro('WhatsApp inválido. Use DDD + número, ex.: (65) 99999-9999.');
  if (b.aceite !== true) return erro('É preciso aceitar o termo para continuar.');
  const foto = lerFoto(b.foto);
  if (foto && 'erro' in foto) return erro(foto.erro);

  // Setor / área / turno precisam ser desta empresa
  const [{ data: setor }, { data: turno }, { data: areasDoSetor }] = await Promise.all([
    db.from('setores').select('id, nome').eq('id', setorId).eq('empresa_id', empresa.id).eq('ativo', true).maybeSingle(),
    db.from('turnos').select('id, nome').eq('id', turnoId).eq('empresa_id', empresa.id).eq('ativo', true).maybeSingle(),
    db.from('areas').select('id, nome').eq('setor_id', setorId).eq('empresa_id', empresa.id).eq('ativo', true),
  ]);
  if (!setor) return erro('Setor inválido.');
  if (!turno) return erro('Turno inválido.');
  const area = areaId ? (areasDoSetor ?? []).find((a) => a.id === areaId) : null;
  if (areaId && !area) return erro('Área inválida para este setor.');
  if (!areaId && (areasDoSetor ?? []).length) return erro('Escolha sua área.');

  // Crachá já existe?
  const { data: existe } = await db
    .from('colaboradores')
    .select('id, pin_hash, ativo, cadastro_status')
    .eq('empresa_id', empresa.id)
    .eq('cracha', cracha)
    .maybeSingle();
  if (existe) {
    if (existe.cadastro_status === 'pendente') return erro('Já existe um cadastro com este crachá aguardando validação.', 409);
    if (existe.ativo && existe.cadastro_status === 'aprovado' && !existe.pin_hash)
      return NextResponse.json({ erro: 'Este crachá já está cadastrado pelo RH. Use "Primeiro acesso" para criar seu PIN.', primeiroAcesso: true }, { status: 409 });
    return erro('Este crachá já está cadastrado. Entre com seu PIN ou procure o RH.', 409);
  }

  const agora = new Date().toISOString();
  const { data: novo, error } = await db
    .from('colaboradores')
    .insert({
      empresa_id: empresa.id,
      nome,
      cracha,
      setor_id: setor.id,
      area_id: area?.id ?? null,
      turno_id: turno.id,
      data_nascimento: nascimento,
      email,
      telefone,
      pin_hash: await hashPin(pin),
      termo_versao: empresa.termo_colaborador_versao,
      termo_aceito_em: agora,
      cadastro_status: 'pendente',
      cadastro_origem: 'autocadastro',
    })
    .select('id')
    .single();
  if (error || !novo) {
    if (error?.code === '23505') return erro('Este crachá já está cadastrado.', 409);
    console.error('cadastro', error);
    return erro('Não foi possível concluir o cadastro. Tente de novo.', 500);
  }

  if (foto && !('erro' in foto)) {
    const caminho = await salvarFoto(db, empresa.id, novo.id, foto);
    if (caminho) await db.from('colaboradores').update({ foto_caminho: caminho }).eq('id', novo.id);
  }

  const ator = { tipo: 'colaborador' as const, id: novo.id, nome };
  await auditar(db, { empresaId: empresa.id, ator, acao: 'colaborador.autocadastro', entidade: 'colaborador', entidadeId: novo.id, detalhes: { cracha, setor: setor.nome, area: area?.nome ?? null, turno: turno.nome, foto: !!foto }, req });
  await auditar(db, { empresaId: empresa.id, ator, acao: 'lgpd.termo_aceito', detalhes: { versao: empresa.termo_colaborador_versao }, req });

  let avisados = 0;
  try {
    avisados = await avisarCadastroPendente(db, empresa, {
      id: novo.id, nome, cracha, setor_id: setor.id, area_id: area?.id ?? null, turno_id: turno.id,
      setor: setor.nome, area: area?.nome ?? null, turno: turno.nome, data_nascimento: nascimento, email, telefone,
    });
  } catch (e) {
    console.error('aviso cadastro', e);
  }
  await dispararEvento(db, empresa.id, 'colaborador.cadastrado', { id: novo.id, nome, cracha, setor: setor.nome, area: area?.nome ?? null, turno: turno.nome, status: 'pendente' }).catch(() => null);

  return NextResponse.json({ ok: true, avisados });
}
