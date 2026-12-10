import 'server-only';
import { NextResponse } from 'next/server';

export function erro(msg: string, status = 400) {
  return NextResponse.json({ erro: msg }, { status });
}

export function ok(dados: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: true, ...dados });
}

export function ipDe(req: Request) {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'desconhecido'
  );
}

export function agenteDe(req: Request) {
  return (req.headers.get('user-agent') ?? '').slice(0, 300);
}

export async function corpoJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const j = await req.json();
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function texto(v: unknown, max = 500) {
  return String(v ?? '').trim().slice(0, max);
}

/** Compara segredos em tempo constante */
export function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
