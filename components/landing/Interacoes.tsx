'use client';

import { useEffect, useState } from 'react';

/** Topo: borda ao rolar, menu no celular e caixa "Entrar" (colaborador pelo apelido da empresa ou gestão) */
export function TopoInterativo({ empresaPadrao, sistema }: { empresaPadrao: string | null; sistema: string }) {
  const [menu, setMenu] = useState(false);
  const [entrar, setEntrar] = useState(false);
  useEffect(() => {
    const topo = document.querySelector('.lp-topo');
    const f = () => topo?.classList.toggle('rolou', window.scrollY > 8);
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  useEffect(() => {
    document.querySelector('.lp-menu')?.classList.toggle('aberto', menu);
  }, [menu]);
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.lp-entrar')) setEntrar(false);
      if ((e.target as HTMLElement).closest('.lp-menu a')) setMenu(false);
    };
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, []);
  return (
    <>
      <div className="lp-entrar">
        <button type="button" aria-expanded={entrar} onClick={() => setEntrar(!entrar)}>Entrar</button>
        {entrar && (
          <div className="caixa">
            <a className="lp-btn cont peq" href={empresaPadrao ? `${sistema}/e/${empresaPadrao}` : `${sistema}/login`}>Sou colaborador</a>
            <hr />
            <a className="lp-btn prim peq" href={`${sistema}/painel`}>Sou da gestão / RH</a>
          </div>
        )}
      </div>
      <button className="lp-hamb" type="button" aria-label="Abrir menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><span /><span /><span /></button>
    </>
  );
}

/** Revela as seções ao rolar (sem JS, tudo aparece normalmente) */
export function Revelar() {
  useEffect(() => {
    const raiz = document.querySelector('.lp');
    if (!raiz || !('IntersectionObserver' in window)) return;
    raiz.classList.add('anima');
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vis'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    raiz.querySelectorAll('.rv').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}
