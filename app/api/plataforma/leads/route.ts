import { superadmin } from '@/lib/superadmin';
import { corpoJson, erro, ok, texto, RE_UUID } from '@/lib/http';

export const dynamic = 'force-dynamic';
const STATUS = ['novo', 'em_contato', 'piloto', 'cliente', 'descartado'];

/** Contatos comerciais vindos da página de apresentação */
export async function GET(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const { data } = await s.db.from('leads').select('*').order('criado_em', { ascending: false }).limit(300);
  return ok({ leads: data ?? [] });
}

export async function PATCH(req: Request) {
  const s = await superadmin(req);
  if ('erro' in s) return erro(s.erro!, s.status);
  const b = await corpoJson(req);
  const id = String(b.id ?? '');
  if (!RE_UUID.test(id)) return erro('Contato inválido.');
  const mud: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (typeof b.status === 'string') {
    if (!STATUS.includes(b.status)) return erro('Situação inválida.');
    mud.status = b.status;
  }
  if (typeof b.anotacao === 'string') mud.anotacao = texto(b.anotacao, 2000) || null;
  await s.db.from('leads').update(mud).eq('id', id);
  return ok();
}
