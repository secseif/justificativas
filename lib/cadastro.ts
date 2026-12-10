import 'server-only';
import type { Db } from './supabase-admin';
import type { Empresa } from './empresa';
import { urlApp } from './empresa';
import { gestoresQueCobrem } from './destinatarios';
import { enviarEmail, modeloCadastroPendente, modeloCadastroDecidido } from './email';
import { enviarPush } from './canais';
import { CARGOS_APROVAM, CARGOS_ADMIN, CARGOS_AVISO_COLAB, fmtData } from './tipos';

export const BUCKET_FOTOS = 'fotos';
const MAX_FOTO = 1024 * 1024;

/** Quem valida um cadastro: quem aprova justificativas daquele setor/área/turno, e RH/admin */
export const CARGOS_VALIDAM = [...CARGOS_APROVAM, ...CARGOS_ADMIN];

/**
 * Recebe a foto como data URL (o navegador já reduz para ~512px JPEG),
 * confere o tipo real pelos primeiros bytes e devolve o conteúdo.
 */
export function lerFoto(dataUrl: unknown): { buf: Buffer; mime: string; ext: string } | { erro: string } | null {
  if (dataUrl === undefined || dataUrl === null || dataUrl === '') return null;
  const m = String(dataUrl).match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { erro: 'Foto inválida. Use JPG, PNG ou WEBP.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_FOTO) return { erro: 'Foto muito grande (máximo 1 MB).' };
  const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  if (jpg) return { buf, mime: 'image/jpeg', ext: 'jpg' };
  if (png) return { buf, mime: 'image/png', ext: 'png' };
  if (webp) return { buf, mime: 'image/webp', ext: 'webp' };
  return { erro: 'Foto inválida. Use JPG, PNG ou WEBP.' };
}

export async function salvarFoto(db: Db, empresaId: string, colabId: string, f: { buf: Buffer; mime: string; ext: string }) {
  const caminho = `${empresaId}/${colabId}.${f.ext}`;
  const { error } = await db.storage.from(BUCKET_FOTOS).upload(caminho, f.buf, { contentType: f.mime, upsert: true });
  if (error) {
    console.error('foto', error);
    return null;
  }
  return caminho;
}

export async function urlsDasFotos(db: Db, caminhos: string[], segundos = 600) {
  const lista = [...new Set(caminhos.filter(Boolean))];
  if (!lista.length) return new Map<string, string>();
  const { data } = await db.storage.from(BUCKET_FOTOS).createSignedUrls(lista, segundos);
  return new Map((data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path as string, x.signedUrl]));
}

type Novo = {
  id: string;
  nome: string;
  cracha: string;
  setor_id: string;
  area_id: string | null;
  turno_id: string;
  setor: string;
  area: string | null;
  turno: string;
  data_nascimento: string | null;
  email: string | null;
  telefone: string | null;
};

/** Avisa a liderança do setor/área/turno (ou o RH, se ninguém cobrir) que há cadastro para validar */
export async function avisarCadastroPendente(db: Db, empresa: Empresa, c: Novo) {
  let dest = await gestoresQueCobrem(db, empresa.id, c.setor_id, c.turno_id, CARGOS_AVISO_COLAB, c.area_id);
  if (!dest.length) dest = await gestoresQueCobrem(db, empresa.id, c.setor_id, c.turno_id, CARGOS_ADMIN, c.area_id);
  const link = `${urlApp()}/painel`;
  const linhas: [string, string][] = [
    ['Nome', c.nome],
    ['Crachá', c.cracha],
    ['Setor', c.area ? `${c.setor} · ${c.area}` : c.setor],
    ['Turno', c.turno],
  ];
  if (c.data_nascimento) linhas.push(['Nascimento', fmtData(c.data_nascimento)]);
  if (c.email) linhas.push(['E-mail', c.email]);
  if (c.telefone) linhas.push(['WhatsApp', c.telefone]);
  const email = modeloCadastroPendente(empresa, linhas, link);
  const tarefas: Promise<unknown>[] = dest
    .filter((d) => d.notif_email)
    .map((d) => enviarEmail({ empresa, to: [d.email], ...email }).catch((x) => console.error('email cadastro', x)));
  tarefas.push(
    enviarPush(db, dest.filter((d) => d.notif_push).map((d) => d.id), {
      titulo: 'Novo cadastro para validar',
      corpo: `${c.nome} · crachá ${c.cracha}`,
      url: '/painel',
    }).catch((x) => console.error('push cadastro', x))
  );
  await Promise.all(tarefas);
  return dest.length;
}

export async function avisarCadastroDecidido(empresa: Empresa, c: { nome: string; email: string | null }, aprovado: boolean, motivo: string | null) {
  if (!c.email) return;
  const m = modeloCadastroDecidido(empresa, c.nome, aprovado, motivo, `${urlApp()}/e/${empresa.slug}`);
  await enviarEmail({ empresa, to: [c.email], ...m }).catch((x) => console.error('email decisão cadastro', x));
}

/** Telefone para o formato internacional usado no WhatsApp (55 + DDD + número) */
export function normalizarWhatsapp(v: string) {
  let d = v.replace(/\D/g, '');
  if (!d) return null;
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (d.length < 12 || d.length > 13) return undefined;
  return d;
}
