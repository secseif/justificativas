import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorDominio } from '@/lib/empresa';
import { Landing, TITULO, DESCRICAO } from '@/components/landing/Landing';
import { SITE_URL } from '@/lib/config';
import './landing.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const base = SITE_URL;
  return {
    title: TITULO,
    description: DESCRICAO,
    alternates: { canonical: base + '/' },
    keywords: ['justificativa de ponto', 'justificativa de falta', 'abono de ponto', 'controle de atrasos', 'aprovação de justificativas', 'RH', 'departamento pessoal', 'turnos', 'indústria', 'LGPD'],
    openGraph: { title: TITULO, description: DESCRICAO, url: base + '/', siteName: 'Justificativas Digitais', locale: 'pt_BR', type: 'website', images: [{ url: base + '/og.png', width: 1200, height: 630, alt: 'Justificativas Digitais' }] },
    twitter: { card: 'summary_large_image', title: TITULO, description: DESCRICAO, images: [base + '/og.png'] },
    robots: { index: true, follow: true },
  };
}

/**
 * Raiz:
 *  - domínio próprio de uma empresa (ex.: grupobarralcool.thepoit.com) → vai para o login dela (/login);
 *  - caso contrário (thepoit.com) → mostra o site de apresentação.
 */
export default async function Inicio() {
  const host = (await headers()).get('host') ?? '';
  let slug: string | null = null;
  try {
    slug = (await empresaPorDominio(supabaseAdmin(), host))?.slug ?? null;
  } catch {}
  if (slug) redirect('/login');
  return <Landing />;
}
