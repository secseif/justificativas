'use client';

import { useEffect, useState } from 'react';

const FAIXAS = ['Até 100', '101 a 300', '301 a 1.000', '1.001 a 3.000', 'Mais de 3.000'];

/** Formulário "quero conhecer / piloto grátis" (vai para a equipe comercial) */
// Erros comuns de digitação no e-mail
const DOMINIOS: Record<string, string> = { 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'outlook.con': 'outlook.com', 'yahoo.con': 'yahoo.com', 'icloud.con': 'icloud.com' };
function sugestaoEmail(email: string) {
  const [u, d] = email.trim().toLowerCase().split('@');
  if (!u || !d) return null;
  if (DOMINIOS[d]) return `${u}@${DOMINIOS[d]}`;
  if (/\.com\.b$|\.com\.brr$/.test(d)) return `${u}@${d.replace(/\.com\.b$|\.com\.brr$/, '.com.br')}`;
  return null;
}

export function FormContato({ pdf, sistema, whatsappLink }: { pdf: string; sistema: string; whatsappLink?: string }) {
  const [f, setF] = useState({ nome: '', empresa: '', cargo: '', email: '', telefone: '', colaboradores: '', mensagem: '', site: '' });
  const [origem, setOrigem] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<'livre' | 'enviando' | 'ok' | 'erro'>('livre');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const u = new URL(window.location.href);
    const o: Record<string, string> = {};
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid']) { const v = u.searchParams.get(k); if (v) o[k] = v.slice(0, 120); }
    if (document.referrer) o.referrer = document.referrer.slice(0, 200);
    setOrigem(o);
  }, []);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });

  const sugestao = sugestaoEmail(f.email);
  // Plano B: se o envio falhar, a pessoa manda os mesmos dados pelo WhatsApp
  const linkWhatsFormulario = whatsappLink
    ? `${whatsappLink.split('?')[0]}?text=${encodeURIComponent(`Olá! Quero conhecer o Justificativas Digitais.\nNome: ${f.nome}\nEmpresa: ${f.empresa}\nCargo: ${f.cargo || '-'}\nE-mail: ${f.email}\nWhatsApp: ${f.telefone || '-'}\nColaboradores: ${f.colaboradores || '-'}${f.mensagem ? `\nComo é hoje: ${f.mensagem}` : ''}`)}`
    : '';

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEstado('enviando');
    const r = await fetch(`${sistema}/api/contato`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, origem }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) {
      setEstado('ok');
      setMsg(j.mensagem || 'Recebemos! Entraremos em contato em até 1 dia útil.');
    } else {
      setEstado('erro');
      setMsg(j.erro || (r ? `Não foi possível enviar agora (erro ${r.status}).` : 'Não foi possível conectar ao nosso servidor agora.') + (whatsappLink ? ' Você pode mandar os mesmos dados pelo WhatsApp, é só tocar no botão abaixo.' : ' Tente de novo em instantes.'));
    }
  }

  if (estado === 'ok')
    return (
      <div className="lp-form" role="status">
        <div className="aviso ok cheio"><b>Pronto, {f.nome.split(' ')[0]}!</b> {msg}</div>
        <p className="cheio" style={{ color: 'var(--tinta-2)' }}>Enquanto isso, a apresentação completa mostra cada tela do sistema.</p>
        <a className="lp-btn prim cheio" href={pdf} download>Baixar a apresentação (PDF)</a>
      </div>
    );

  return (
    <form className="lp-form" onSubmit={enviar} id="formulario">
      <label>Seu nome<input required maxLength={120} autoComplete="name" {...campo('nome')} /></label>
      <label>Empresa<input required maxLength={120} autoComplete="organization" {...campo('empresa')} /></label>
      <label>E-mail corporativo<input required type="email" maxLength={160} autoComplete="email" {...campo('email')} />
        {sugestao && <button type="button" className="botao-sug" onClick={() => setF({ ...f, email: sugestao })}>Você quis dizer <b>{sugestao}</b>?</button>}
      </label>
      <label>WhatsApp<input inputMode="tel" maxLength={40} autoComplete="tel" placeholder="(00) 00000-0000" {...campo('telefone')} /></label>
      <label>Cargo<input maxLength={80} placeholder="RH, DP, gerente…" {...campo('cargo')} /></label>
      <label>Colaboradores<select required {...campo('colaboradores')}><option value="">Selecione</option>{FAIXAS.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="cheio">Como é hoje? (opcional)<textarea rows={3} maxLength={2000} placeholder="Ex.: 3 turnos, justificativas por papel e WhatsApp, ponto no Senior…" {...campo('mensagem')} /></label>
      <label className="mel" aria-hidden="true">Não preencha<input tabIndex={-1} autoComplete="off" {...campo('site')} /></label>
      {estado === 'erro' && <div className="aviso erro" role="alert">{msg}</div>}
      {estado === 'erro' && linkWhatsFormulario && <a className="lp-btn cheio" style={{ background: '#1f9d55', color: '#fff' }} href={linkWhatsFormulario} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>}
      <button className="lp-btn prim cheio" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Quero o piloto gratuito'}</button>
      <p className="legal">Usamos seus dados só para responder a este contato. Veja a <a href={`${sistema}/privacidade`}>política de privacidade</a>.</p>
    </form>
  );
}
