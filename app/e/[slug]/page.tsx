import { redirect } from 'next/navigation';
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
  if (!e) {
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
            <div className="rotulo">Empresa não encontrada</div>
            <p className="meta" style={{ marginTop: 4 }}>
              Não encontramos uma empresa com o apelido <strong>{slug}</strong>. Confira o apelido no link ou no QR code que a sua empresa divulgou — ele vem depois de <strong>/e/</strong>.
            </p>
            <a className="btn" href="/login">Tentar outro apelido</a>
          </div>
          <p className="meta" style={{ margin: 0, textAlign: 'center' }}>
            <a href="/ajuda">Ajuda</a> · <a href="/painel">Painel da gestão</a>
          </p>
        </main>
      </>
    );
  }
  // link antigo: leva para o apelido atual (mantém ?ativar=… do quiosque)
  if (e.slug !== slug) {
    const q = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v !== undefined ? [[k, v]] : [])) as [string, string][]).toString();
    redirect(`/e/${e.slug}${q ? `?${q}` : ''}`);
  }
  const pedirLocal = await temCercaConfigurada(db, e);
  return <AppColaborador empresa={empresaPublica(e, pedirLocal)} modo="pessoal" />;
}
