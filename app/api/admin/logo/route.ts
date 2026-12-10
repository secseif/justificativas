import { supabaseAdmin } from '@/lib/supabase-admin';
import { adminDaRequisicao } from '@/lib/admin';
import { auditar } from '@/lib/auditoria';
import { bloqueioEscrita } from '@/lib/piloto';
import { urlApp } from '@/lib/empresa';
import { corpoJson, erro, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 400 * 1024;

/** Envia a logo (imagem PNG, JPG ou WEBP já reduzida no navegador) */
export async function POST(req: Request) {
  const db = supabaseAdmin();
  const r = await adminDaRequisicao(db, req, true);
  if ('erro' in r) return erro(r.erro, r.status);
  const bl = bloqueioEscrita(r.ctx.empresa);
  if (bl) return erro(bl, 423);
  const b = await corpoJson(req);
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dados ?? ''));
  if (!m) return erro('Envie uma imagem PNG, JPG ou WEBP.');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_BYTES) return erro('A imagem ficou grande demais. Use uma logo menor (até 400 KB).');
  // confere a assinatura do arquivo (não confia só no tipo declarado)
  const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  const webp = buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  if (!(m[1] === 'image/png' ? png : m[1] === 'image/jpeg' ? jpg : webp)) return erro('O arquivo não parece ser uma imagem válida.');

  const empresaId = r.ctx.empresa.id;
  const { error } = await db.from('empresas_logo').upsert({ empresa_id: empresaId, mime: m[1], dados: m[2], atualizado_em: new Date().toISOString() }, { onConflict: 'empresa_id' });
  if (error) return erro(/does not exist|schema cache/.test(error.message) ? 'O banco está sem a tabela da logo. Rode o script 30 no Supabase.' : 'Não foi possível salvar a logo.', 500);
  const logo_url = `${urlApp()}/api/marca/${empresaId}?v=${Date.now()}`;
  await db.from('empresas').update({ logo_url }).eq('id', empresaId);
  await auditar(db, { empresaId, ator: { tipo: 'gestor', id: r.ctx.id, nome: r.ctx.nome }, acao: 'empresa.logo', detalhes: { tamanho: buf.length, tipo: m[1] }, req });
  return ok({ logo_url });
}

/** Remove a logo */
export async function DELETE(req: Request) {
  const db = supabaseAdmin();
  const r = await adminDaRequisicao(db, req, true);
  if ('erro' in r) return erro(r.erro, r.status);
  await db.from('empresas_logo').delete().eq('empresa_id', r.ctx.empresa.id);
  await db.from('empresas').update({ logo_url: null }).eq('id', r.ctx.empresa.id);
  return ok({});
}
