import { randomBytes } from 'crypto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { bloqueioEscrita } from '@/lib/piloto';
import { adminDaRequisicao } from '@/lib/admin';
import { auditar } from '@/lib/auditoria';
import { importarColaboradores } from '@/lib/importacao';
import { gerarChave, ESCOPOS_API } from '@/lib/apikey';
import { dispararEvento } from '@/lib/webhooks';
import { CAMPOS_EMPRESA } from '@/lib/admin-campos';
import { validarCampos } from '@/lib/validar';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';
import { novaChaveQuiosque } from '@/lib/presenca';
import { enviarLinkAcesso } from '@/lib/acesso';
import { CARGOS, CARGOS_AMPLOS } from '@/lib/tipos';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
function senhaTemporaria(tamanho = 12) {
  const b = randomBytes(tamanho);
  let s = '';
  for (let i = 0; i < tamanho; i++) s += ALFABETO[b[i] % ALFABETO.length];
  return s + '#7'; // garante número e símbolo
}

/**
 * Ações especiais da Administração:
 *   importar · redefinir_pin · criar_chave · revogar_chave · testar_webhook · empresa
 */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const b = await corpoJson(req);
  const acao = String(b.acao ?? '');
  const somenteAdmin = ['criar_chave', 'revogar_chave', 'testar_webhook', 'empresa', 'quiosque_criar', 'quiosque_desativar'].includes(acao);
  const r = await adminDaRequisicao(db, req, somenteAdmin);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) return erro(bl, 423);
  const ator = { tipo: 'gestor' as const, id: ctx.id, nome: ctx.nome };

  switch (acao) {
    case 'importar': {
      const linhas = Array.isArray(b.linhas) ? b.linhas : [];
      if (!linhas.length) return erro('Planilha vazia.');
      if (linhas.length > 20000) return erro('Máximo de 20.000 linhas por vez.');
      const res = await importarColaboradores(db, ctx.empresa.id, linhas, {
        criarFaltantes: b.criarFaltantes === true,
        desativarAusentes: b.desativarAusentes === true,
        limite: ctx.empresa.limite_colaboradores,
      });
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'colaboradores.importados', detalhes: { ...res, erros: res.erros.length }, req });
      return ok(res);
    }

    case 'link_acesso': {
      // (re)envia ao gestor o link para criar/redefinir a senha, pela forma de envio da empresa
      const id = texto(b.id, 40);
      if (!RE_UUID.test(id)) return erro('Cadastro inválido.');
      const { data: g } = await db.from('gestores').select('id, nome, email, user_id, ativo').eq('id', id).eq('empresa_id', ctx.empresa.id).maybeSingle();
      if (!g) return erro('Cadastro não encontrado.', 404);
      if (!g.ativo) return erro('Esta pessoa está desativada.');
      const r = await enviarLinkAcesso(db, { email: g.email, nome: g.nome, empresa: ctx.empresa, tipo: g.user_id ? 'recuperar' : 'convite' });
      if (r.userId && !g.user_id) await db.from('gestores').update({ user_id: r.userId }).eq('id', g.id);
      if (r.erro) return erro(`O e-mail não saiu: ${r.erro}`);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'gestor.link_acesso', entidade: 'gestor', entidadeId: g.id, detalhes: { email: g.email }, req });
      return ok({ mensagem: `Link de acesso enviado para ${g.email}. A pessoa toca no botão do e-mail e cria a senha.` });
    }

    case 'redefinir_pin': {
      const id = texto(b.id, 40);
      if (!RE_UUID.test(id)) return erro('Colaborador inválido.');
      const { data } = await db
        .from('colaboradores')
        .update({ pin_hash: null, pin_tentativas: 0, pin_bloqueado_ate: null })
        .eq('id', id)
        .eq('empresa_id', ctx.empresa.id)
        .select('nome')
        .maybeSingle();
      if (!data) return erro('Colaborador não encontrado.', 404);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'colaborador.pin_redefinido', entidade: 'colaborador', entidadeId: id, req });
      return ok({ mensagem: `PIN de ${data.nome} redefinido. No próximo acesso, a pessoa cria um novo com a data de nascimento.` });
    }

    case 'criar_chave': {
      const nome = texto(b.nome, 80);
      const escopos = (Array.isArray(b.escopos) ? b.escopos : []).filter((e) => e in ESCOPOS_API) as string[];
      if (!nome || !escopos.length) return erro('Dê um nome e escolha as permissões.');
      const { chave, prefixo, hash } = gerarChave();
      const { data } = await db.from('api_chaves').insert({ empresa_id: ctx.empresa.id, nome, prefixo, hash, escopos }).select('id').single();
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'api.chave_criada', entidade: 'api_chave', entidadeId: data?.id, detalhes: { nome, escopos }, req });
      return ok({ chave, aviso: 'Copie agora: por segurança ela não será mostrada de novo.' });
    }

    case 'revogar_chave': {
      const id = texto(b.id, 40);
      await db.from('api_chaves').update({ revogada_em: new Date().toISOString() }).eq('id', id).eq('empresa_id', ctx.empresa.id);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'api.chave_revogada', entidade: 'api_chave', entidadeId: id, req });
      return ok();
    }

    case 'testar_webhook': {
      await dispararEvento(db, ctx.empresa.id, 'justificativa.criada', { teste: true, mensagem: 'Evento de teste do sistema de justificativas.' });
      return ok({ mensagem: 'Evento de teste enviado. Confira o resultado em "Entregas".' });
    }

    case 'quiosque_criar': {
      const nome = texto(b.nome, 80);
      if (nome.length < 2) return erro('Dê um nome ao quiosque (ex.: Portaria Biodiesel).');
      const unidadeId = b.unidade_id ? texto(b.unidade_id, 40) : null;
      if (unidadeId) {
        const { data: u } = await db.from('unidades').select('id').eq('id', unidadeId).eq('empresa_id', ctx.empresa.id).maybeSingle();
        if (!u) return erro('Unidade inválida.');
      }
      const { chave, hash } = novaChaveQuiosque();
      const { data, error } = await db.from('quiosques').insert({ empresa_id: ctx.empresa.id, nome, chave_hash: hash, unidade_id: unidadeId }).select('id').single();
      if (error) return erro('Não foi possível cadastrar.', 500);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'quiosque.cadastrado', entidade: 'quiosque', entidadeId: data.id, detalhes: { nome }, req });
      return ok({ chave, slug: ctx.empresa.slug });
    }

    case 'quiosque_desativar': {
      const id = texto(b.id, 40);
      if (!RE_UUID.test(id)) return erro('Quiosque inválido.');
      const { data } = await db.from('quiosques').update({ ativo: false }).eq('id', id).eq('empresa_id', ctx.empresa.id).select('nome').maybeSingle();
      if (!data) return erro('Quiosque não encontrado.', 404);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'quiosque.desativado', entidade: 'quiosque', entidadeId: id, detalhes: { nome: data.nome }, req });
      return ok();
    }

    case 'empresa': {
      const v = validarCampos(CAMPOS_EMPRESA, (b.dados ?? {}) as Record<string, unknown>, true);
      if ('erro' in v) return erro(v.erro!);
      const d = v.dados!;
      if (d.fuso) {
        try {
          new Intl.DateTimeFormat('pt-BR', { timeZone: String(d.fuso) });
        } catch {
          return erro('Fuso horário inválido.');
        }
      }
      if (d.email_dias !== undefined) {
        const dias = ((d.email_dias as string[] | null) ?? []).map(Number).filter((n) => n >= 1 && n <= 7);
        if (!dias.length) return erro('Escolha ao menos um dia administrativo.');
        d.email_dias = [...new Set(dias)].sort();
      }
      if (d.email_horario_inicio && d.email_horario_fim && String(d.email_horario_fim) <= String(d.email_horario_inicio))
        return erro('O fim do horário administrativo precisa ser depois do início.');
      if (d.codigo_cadastro !== undefined) {
        const cod = String(d.codigo_cadastro ?? '').toUpperCase().replace(/\s/g, '');
        if (!/^[A-Z0-9]{4,20}$/.test(cod)) return erro('Código da empresa: de 4 a 20 letras ou números, sem espaços.');
        d.codigo_cadastro = cod;
      }
      if (d.dominio) d.dominio = String(d.dominio).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      const { error } = await db.from('empresas').update(d).eq('id', ctx.empresa.id);
      if (error) return erro(error.code === '23505' ? 'Este domínio já está em uso.' : 'Não foi possível salvar.', 400);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'empresa.configuracoes', detalhes: Object.fromEntries(Object.keys(d).map((k) => [k, k.startsWith('termo_') && k.endsWith('texto') ? '(texto alterado)' : d[k]])), req });
      return ok();
    }

    case 'promover': {
      // Transforma um colaborador em acesso de gestão, com senha temporária (troca obrigatória no 1º login)
      const cracha = texto(b.cracha, 30);
      const cargo = texto(b.cargo, 20);
      const emailIn = texto(b.email, 120).trim().toLowerCase();
      if (!cracha) return erro('Informe o crachá do colaborador.');
      if (!(cargo in CARGOS) || cargo === 'admin') return erro('Escolha um cargo de gestão válido.');
      const { data: col } = await db
        .from('colaboradores')
        .select('id, nome, cracha, email, setor_id, area_id, turno_id, ativo')
        .eq('empresa_id', ctx.empresa.id)
        .eq('cracha', cracha)
        .maybeSingle();
      if (!col || !col.ativo) return erro('Não encontramos um colaborador ativo com esse crachá.', 404);
      const email = emailIn || (col.email || '').trim().toLowerCase();
      if (!email) return erro('Informe um e-mail para o acesso de gestão desta pessoa (ela não tem e-mail no cadastro).');
      const { data: jaG } = await db.from('gestores').select('id, nome').eq('empresa_id', ctx.empresa.id).eq('cracha', col.cracha).maybeSingle();
      if (jaG) return erro(`O crachá ${col.cracha} já está ligado ao acesso de gestão de ${jaG.nome}.`);
      const { data: jaEmail } = await db.from('gestores').select('id').ilike('email', email).maybeSingle();
      if (jaEmail) return erro('Este e-mail já tem um acesso de gestão. Use outro e-mail.');

      const { data: g, error: eg } = await db
        .from('gestores')
        .insert({ empresa_id: ctx.empresa.id, nome: col.nome, cracha: col.cracha, email, cargo, ativo: true, senha_provisoria: true })
        .select('id')
        .single();
      if (eg || !g) return erro(eg?.code === '23505' ? 'Este e-mail já tem um acesso de gestão.' : 'Não foi possível criar o acesso de gestão.', 400);

      // Escopo inicial: líder cobre o próprio setor+turno; demais cargos cobrem o setor; RH/diretoria = empresa inteira (sem escopo)
      if (!CARGOS_AMPLOS.includes(cargo)) {
        await db.from('gestor_escopos').insert({ gestor_id: g.id, setor_id: col.setor_id, area_id: col.area_id, turno_id: cargo === 'lider' ? col.turno_id : null });
      }

      const senha = senhaTemporaria();
      const { data: u, error: eu } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
      if (eu || !u?.user) {
        await db.from('gestor_escopos').delete().eq('gestor_id', g.id);
        await db.from('gestores').delete().eq('id', g.id);
        return erro(`Não foi possível criar o login (${eu?.message ?? 'erro'}). Verifique se o e-mail já existe.`, 400);
      }
      await db.from('gestores').update({ user_id: u.user.id }).eq('id', g.id);
      await auditar(db, { empresaId: ctx.empresa.id, ator, acao: 'gestor.promovido', entidade: 'gestor', entidadeId: g.id, detalhes: { nome: col.nome, cargo, email }, req });
      return ok({ nome: col.nome, email, senha, cargo });
    }
  }
  return erro('Ação inválida.');
}

/** Configurações da empresa (leitura) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await adminDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  if (new URL(req.url).searchParams.get('quiosques')) {
    const { data } = await db.from('quiosques').select('id, nome, ativo, criado_em, ultimo_uso, unidades(nome)').eq('empresa_id', r.ctx.empresa.id).order('criado_em');
    return ok({ quiosques: data ?? [] });
  }
  const e = r.ctx.empresa as unknown as Record<string, unknown>;
  return ok({
    empresa: Object.fromEntries(CAMPOS_EMPRESA.map((c) => [c.nome, c.nome === 'email_dias' ? ((e[c.nome] as number[] | null) ?? []).map(String) : e[c.nome]])),
    plano: { nome: r.ctx.empresa.plano, limite: r.ctx.empresa.limite_colaboradores, slug: r.ctx.empresa.slug },
    podeEditar: r.ctx.cargo === 'admin',
  });
}
