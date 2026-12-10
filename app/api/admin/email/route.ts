import { supabaseAdmin } from '@/lib/supabase-admin';
import { adminDaRequisicao } from '@/lib/admin';
import { auditar } from '@/lib/auditoria';
import { bloqueioEscrita } from '@/lib/piloto';
import { cifrar, decifrar, problemaChaveCripto, temChaveCripto } from '@/lib/cripto';
import { enviarEmail, explicarErroEmail, limparCacheEmail, listaEmails } from '@/lib/email';
import { corpoJson, erro, ok, texto } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const RE_EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** Forma de envio de e-mail da empresa (a senha nunca volta para a tela) */
export async function GET(req: Request) {
  const db = supabaseAdmin();
  const r = await adminDaRequisicao(db, req);
  if ('erro' in r) return erro(r.erro, r.status);
  const { data, error } = await db.from('empresas_email').select('*').eq('empresa_id', r.ctx.empresa.id).maybeSingle();
  if (error) return erro('O banco está sem a tabela de envio de e-mail. Rode o script 29 no Supabase.', 500);
  const d = (data ?? {}) as Record<string, unknown>;
  return ok({
    config: {
      modo: d.modo ?? 'resend',
      remetente: d.remetente ?? '',
      nome_remetente: d.nome_remetente ?? '',
      smtp_host: d.smtp_host ?? 'smtp.office365.com',
      smtp_porta: d.smtp_porta ?? 587,
      smtp_seguro: !!d.smtp_seguro,
      smtp_usuario: d.smtp_usuario ?? '',
      tem_senha: !!d.smtp_senha_cifrada,
      graph_tenant: d.graph_tenant ?? '',
      graph_client_id: d.graph_client_id ?? '',
      graph_remetente: d.graph_remetente ?? '',
      tem_segredo: !!d.graph_segredo_cifrado,
      testado_em: d.testado_em ?? null,
      teste_ok: d.teste_ok ?? null,
      ultimo_erro: d.ultimo_erro ?? null,
    },
    padrao: (process.env.EMAIL_REMETENTE || '').replace(/.*<([^>]+)>.*/, '$1') || null,
    chaveCripto: temChaveCripto(),
    problemaChave: problemaChaveCripto(),
    podeEditar: r.ctx.cargo === 'admin',
    meuEmail: r.ctx.email,
  });
}

/** acao: "salvar" (modo, remetente, SMTP) ou "testar" (manda um e-mail de teste para quem está logado) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await adminDaRequisicao(db, req, true);
  if ('erro' in r) return erro(r.erro, r.status);
  const { ctx } = r;
  const bl = bloqueioEscrita(ctx.empresa);
  if (bl) return erro(bl, 423);
  const b = await corpoJson(req);
  const empresaId = ctx.empresa.id;

  if (b.acao === 'salvar') {
    const modo = b.modo === 'smtp' ? 'smtp' : b.modo === 'graph' ? 'graph' : 'resend';
    const remetente = texto(b.remetente, 200).trim().toLowerCase();
    const nome = texto(b.nome_remetente, 80).replace(/[<>"\r\n]/g, '').trim();
    if (remetente && !RE_EMAIL.test(remetente)) return erro('Remetente: informe um e-mail válido (ou deixe vazio para usar o padrão).');
    const linha: Record<string, unknown> = { empresa_id: empresaId, modo, remetente: remetente || null, nome_remetente: nome || null, atualizado_em: new Date().toISOString() };
    if (modo === 'smtp') {
      const host = texto(b.smtp_host, 120).trim().toLowerCase();
      const porta = Number(b.smtp_porta) || 587;
      const usuario = texto(b.smtp_usuario, 200).trim().toLowerCase();
      const local = process.env.SMTP_PERMITIR_LOCAL === '1' && /^(localhost|127\.0\.0\.1)$/.test(host); // só em testes
      if (!local && (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(host))) return erro('Servidor SMTP inválido (Microsoft 365: smtp.office365.com).');
      if (porta < 1 || porta > 65535) return erro('Porta inválida (Microsoft 365: 587).');
      if (!RE_EMAIL.test(usuario)) return erro('Usuário: use o e-mail completo da caixa que vai enviar.');
      Object.assign(linha, { smtp_host: host, smtp_porta: porta, smtp_seguro: b.smtp_seguro === true || porta === 465, smtp_usuario: usuario });
      const senha = typeof b.smtp_senha === 'string' ? b.smtp_senha : '';
      if (senha) {
        if (!temChaveCripto()) return erro(`${problemaChaveCripto()} Ela guarda a senha com segurança. Ajuste, faça Redeploy e tente de novo.`);
        linha.smtp_senha_cifrada = cifrar(senha.slice(0, 500));
      } else {
        const { data: atual } = await db.from('empresas_email').select('smtp_senha_cifrada').eq('empresa_id', empresaId).maybeSingle();
        if (!atual?.smtp_senha_cifrada) return erro('Informe a senha da caixa de e-mail.');
      }
      linha.teste_ok = null;
    }
    if (modo === 'graph') {
      const tenant = texto(b.graph_tenant, 100).trim().toLowerCase();
      const clientId = texto(b.graph_client_id, 60).trim().toLowerCase();
      const caixa = texto(b.graph_remetente, 200).trim().toLowerCase();
      const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
      if (!GUID.test(tenant) && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(tenant)) return erro('ID do diretório (locatário): use o código no formato 00000000-0000-0000-0000-000000000000 (ou o domínio, ex.: suaempresa.com.br).');
      if (!GUID.test(clientId)) return erro('ID do aplicativo (cliente): use o código no formato 00000000-0000-0000-0000-000000000000.');
      if (!RE_EMAIL.test(caixa)) return erro('Informe o e-mail da caixa que vai enviar.');
      Object.assign(linha, { graph_tenant: tenant, graph_client_id: clientId, graph_remetente: caixa });
      const segredo = typeof b.graph_segredo === 'string' ? b.graph_segredo.trim() : '';
      if (segredo) {
        if (!temChaveCripto()) return erro(`${problemaChaveCripto()} Ela guarda o segredo com segurança. Ajuste, faça Redeploy e tente de novo.`);
        linha.graph_segredo_cifrado = cifrar(segredo.slice(0, 500));
      } else {
        const { data: atual } = await db.from('empresas_email').select('graph_segredo_cifrado').eq('empresa_id', empresaId).maybeSingle();
        if (!atual?.graph_segredo_cifrado) return erro('Informe o segredo do aplicativo (o "Valor" gerado no Azure).');
      }
      linha.teste_ok = null;
    }
    const { error } = await db.from('empresas_email').upsert(linha, { onConflict: 'empresa_id' });
    if (error) return erro(`Não foi possível salvar (${error.message}).`, 500);
    limparCacheEmail(empresaId);
    await auditar(db, {
      empresaId,
      ator: { tipo: 'gestor', id: ctx.id, nome: ctx.nome },
      acao: 'empresa.envio_email',
      detalhes: { modo, remetente: remetente || null, smtp_host: linha.smtp_host ?? null, smtp_usuario: linha.smtp_usuario ?? null, senha_trocada: !!linha.smtp_senha_cifrada, graph_remetente: linha.graph_remetente ?? null, segredo_trocado: !!linha.graph_segredo_cifrado },
      req,
    });
    return ok({ mensagem: modo !== 'resend' ? 'Salvo. Agora toque em "Enviar e-mail de teste" para conferir.' : 'Salvo.' });
  }

  if (b.acao === 'testar') {
    const para = listaEmails(texto(b.para, 200) || ctx.email);
    if (!para.length) return erro('Informe um e-mail para receber o teste.');
    limparCacheEmail(empresaId);
    const quando = new Date().toLocaleString('pt-BR', { timeZone: ctx.empresa.fuso });
    try {
      // conferência rápida: a senha guardada ainda pode ser lida?
      const { data: c } = await db.from('empresas_email').select('modo, smtp_senha_cifrada, graph_segredo_cifrado').eq('empresa_id', empresaId).maybeSingle();
      if (c?.modo === 'smtp' && c.smtp_senha_cifrada) decifrar(c.smtp_senha_cifrada);
      if (c?.modo === 'graph' && c.graph_segredo_cifrado) decifrar(c.graph_segredo_cifrado);
      await enviarEmail({
        empresa: ctx.empresa,
        to: para,
        assunto: `Teste de envio · ${ctx.empresa.nome} · Justificativas`,
        html: `<p>Este é um e-mail de teste do sistema de justificativas da <strong>${ctx.empresa.nome.replace(/[<>&]/g, '')}</strong>, pedido por ${ctx.nome.replace(/[<>&]/g, '')} em ${quando}.</p><p>Se você recebeu, o envio está funcionando.</p>`,
        texto: `Teste de envio do sistema de justificativas da ${ctx.empresa.nome}, pedido por ${ctx.nome} em ${quando}. Se você recebeu, o envio está funcionando.`,
      });
      await db.from('empresas_email').update({ testado_em: new Date().toISOString(), teste_ok: true, ultimo_erro: null }).eq('empresa_id', empresaId);
      return ok({ mensagem: `E-mail de teste enviado para ${para.join(', ')}. Confira a caixa de entrada (e o spam).` });
    } catch (e) {
      const msg = explicarErroEmail(e);
      await db.from('empresas_email').update({ testado_em: new Date().toISOString(), teste_ok: false, ultimo_erro: msg }).eq('empresa_id', empresaId);
      return erro(msg, 400);
    }
  }
  return erro('Ação inválida.');
}
