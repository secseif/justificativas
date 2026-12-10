import 'server-only';
import { iguais } from './http';

/** Tarefas agendadas: a Vercel envia "Authorization: Bearer <CRON_SECRET>" */
export function cronAutorizado(req: Request) {
  const s = process.env.CRON_SECRET;
  if (!s) return false;
  const h = req.headers.get('authorization') ?? '';
  return iguais(h, `Bearer ${s}`);
}
