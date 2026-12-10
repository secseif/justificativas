import { NextResponse } from 'next/server';
import { cookieSair } from '@/lib/sessao-colab';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', cookieSair());
  return res;
}
