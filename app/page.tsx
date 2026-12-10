import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { empresaPorDominio } from '@/lib/empresa';
import { EntrarColaborador } from '@/components/EntrarColaborador';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Entrar · Justificativas Digitais', robots: { index: false, follow: false } };

/**
 * Entrada do sistema.
 *  - domínio próprio de uma empresa → vai direto para o app dela;
 *  - senão, mostra os caminhos de acesso (colaborador pelo apelido da empresa, gestão, site).
 * A apresentação para vender fica no projeto separado do site (SITE_URL).
 */
export default async function Inicio() {
  const host = (await headers()).get('host') ?? '';
  let slug: string | null = null;
  try {
    slug = (await empresaPorDominio(supabaseAdmin(), host))?.slug ?? null;
  } catch {}
  if (slug) redirect(`/e/${slug}`);
  const padrao = (process.env.NEXT_PUBLIC_EMPRESA_PADRAO || '').trim() || null;
  const site = (process.env.SITE_URL || '').replace(/\/$/, '');

  return (
    <>
      <header className="topo">
        <div className="topo-in" style={{ alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/simbolo.svg" alt="" width={40} height={40} />
            <div><h1>Justificativas Digitais</h1><p>Saídas, atrasos, intervalos e faltas</p></div>
          </div>
        </div>
      </header>
      <main className="conteudo">
        <div className="cartao">
          <div className="rotulo">Sou colaborador</div>
          <EntrarColaborador padrao={padrao} />
        </div>
        <div className="cartao">
          <div className="rotulo">Sou da gestão ou do RH</div>
          <a className="btn" href="/painel">Entrar no painel de gestão</a>
        </div>
        <p className="meta" style={{ margin: 0, textAlign: 'center' }}>
          <a href="/ajuda">Ajuda</a> · <a href="/privacidade">Privacidade</a> · <a href="/termos">Termos de uso</a>
          {site && <> · <a href={site}>Conheça o sistema</a></>}
        </p>
      </main>
    </>
  );
}
