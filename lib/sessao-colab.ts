import 'server-only';
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import type { Db } from './supabase-admin';
import { empresaPorId, type Empresa } from './empresa';

const scrypt = promisify(scryptCb) as (s: string, salt: Buffer, n: number) => Promise<Buffer>;

export const COOKIE_COLAB = 'sj_colab';
export const TTL_PESSOAL = 60 * 60 * 24 * 7; // 7 dias no celular da pessoa
export const TTL_QUIOSQUE = 60 * 5; // 5 minutos no tablet da portaria

function segredo() {
  const s = process.env.SESSAO_SEGREDO;
  if (!s || s.length < 32) throw new Error('SESSAO_SEGREDO ausente ou curto (mínimo 32 caracteres).');
  return s;
}

// ---------------- PIN ----------------
export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  const h = await scrypt(pin, salt, 32);
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}

export async function conferirPin(pin: string, armazenado: string | null) {
  if (!armazenado) return false;
  const [alg, s, h] = armazenado.split('$');
  if (alg !== 'scrypt' || !s || !h) return false;
  const calc = await scrypt(pin, Buffer.from(s, 'base64'), 32);
  const ref = Buffer.from(h, 'base64');
  return ref.length === calc.length && timingSafeEqual(ref, calc);
}

export function pinFraco(pin: string) {
  if (!/^\d{4,6}$/.test(pin)) return 'O PIN deve ter de 4 a 6 números.';
  if (/^(\d)\1+$/.test(pin)) return 'Não use números repetidos (ex.: 1111).';
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'Não use sequências (ex.: 1234).';
  return null;
}

// ---------------- Token assinado ----------------
type Carga = { c: string; e: string; q: boolean; exp: number };

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export function criarToken(colabId: string, empresaId: string, quiosque: boolean) {
  const carga: Carga = {
    c: colabId,
    e: empresaId,
    q: quiosque,
    exp: Math.floor(Date.now() / 1000) + (quiosque ? TTL_QUIOSQUE : TTL_PESSOAL),
  };
  const corpo = b64(JSON.stringify(carga));
  const ass = b64(createHmac('sha256', segredo()).update(corpo).digest());
  return `${corpo}.${ass}`;
}

export function lerToken(token?: string | null): Carga | null {
  if (!token) return null;
  const [corpo, ass] = token.split('.');
  if (!corpo || !ass) return null;
  const esperado = b64(createHmac('sha256', segredo()).update(corpo).digest());
  const a = Buffer.from(ass);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const c = JSON.parse(Buffer.from(corpo, 'base64url').toString()) as Carga;
    if (c.exp < Date.now() / 1000) return null;
    return c;
  } catch {
    return null;
  }
}

function tokenDaRequisicao(req: Request) {
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Colab ')) return auth.slice(6);
  const cookie = req.headers.get('cookie') ?? '';
  const m = cookie.match(new RegExp(`(?:^|; )${COOKIE_COLAB}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export type ColabCtx = {
  colab: {
    id: string;
    nome: string;
    cracha: string;
    matricula: string | null;
    email: string | null;
    telefone: string | null;
    setor_id: string;
    area_id: string | null;
    turno_id: string;
    termo_versao: string | null;
    foto_caminho: string | null;
    setores: { nome: string } | null;
    areas: { nome: string } | null;
    turnos: { nome: string; inicio: string | null; fim: string | null; intervalo_min: number; intervalo_inicio?: string | null } | null;
  };
  empresa: Empresa;
  quiosque: boolean;
};

export async function colabDaRequisicao(db: Db, req: Request): Promise<ColabCtx | null> {
  const carga = lerToken(tokenDaRequisicao(req));
  if (!carga) return null;
  const { data: c } = await db
    .from('colaboradores')
    .select('id, nome, cracha, matricula, email, telefone, setor_id, area_id, turno_id, termo_versao, foto_caminho, empresa_id, ativo, cadastro_status, setores(nome), areas(nome), turnos(nome, inicio, fim, intervalo_min, intervalo_inicio)')
    .eq('id', carga.c)
    .maybeSingle();
  if (!c || !c.ativo || c.cadastro_status !== 'aprovado' || c.empresa_id !== carga.e) return null;
  const empresa = await empresaPorId(db, carga.e);
  if (!empresa) return null;
  return { colab: c as unknown as ColabCtx['colab'], empresa, quiosque: carga.q };
}

export function cookieSessao(token: string) {
  const seguro = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_COLAB}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL_PESSOAL}${seguro}`;
}

export function cookieSair() {
  return `${COOKIE_COLAB}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
