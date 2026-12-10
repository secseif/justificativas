import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorSlug, empresaPublica } from '@/lib/empresa';
import { temCercaConfigurada } from '@/lib/presenca';
import AppColaborador from '@/components/colaborador/AppColaborador';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const e = await empresaPorSlug(supabaseAdmin(), slug);
  return { title: e ? `Justificativas · ${e.nome}` : 'Justificativas' };
}

export default async function Pagina({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const db = supabaseAdmin();
  const e = await empresaPorSlug(db, slug);
  if (!e) notFound();
  // link antigo: leva para o apelido atual (mantém ?ativar=… do quiosque)
  if (e.slug !== slug) {
    const q = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v !== undefined ? [[k, v]] : [])) as [string, string][]).toString();
    redirect(`/e/${e.slug}${q ? `?${q}` : ''}`);
  }
  const pedirLocal = await temCercaConfigurada(db, e);
  return <AppColaborador empresa={empresaPublica(e, pedirLocal)} modo="pessoal" />;
}
