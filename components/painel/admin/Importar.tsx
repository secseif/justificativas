'use client';

import { useState } from 'react';
import { api, baixarArquivo } from '../../cliente';

const COLUNAS = ['nome', 'cracha', 'matricula', 'setor', 'area', 'turno', 'email', 'telefone', 'nascimento', 'ativo'];
const SINONIMOS: Record<string, string> = {
  'crachá': 'cracha', 'nº crachá': 'cracha', badge: 'cracha', 'matrícula': 'matricula', 'e-mail': 'email', whatsapp: 'telefone',
  celular: 'telefone', 'data de nascimento': 'nascimento', 'data nascimento': 'nascimento', 'nascimento (dd/mm/aaaa)': 'nascimento', situacao: 'ativo', 'situação': 'ativo',
};

/** Lê CSV do Excel (separador ; ou ,) respeitando aspas */
function lerCsv(txt: string) {
  const t = txt.replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g)?.length ?? 0) >= (t.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let campo = '';
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((x) => x.trim())) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.some((x) => x.trim())) linhas.push(linha);
  return linhas;
}

export default function Importar({ aoMudar }: { aoMudar: () => void }) {
  const [linhas, setLinhas] = useState<Record<string, string>[]>([]);
  const [cab, setCab] = useState<string[]>([]);
  const [criar, setCriar] = useState(true);
  const [desativar, setDesativar] = useState(false);
  const [res, setRes] = useState<{ criados: number; atualizados: number; desativados: number; erros: { linha: number; cracha: string; erro: string }[] } | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function ler(f: File | undefined) {
    setRes(null);
    setErro('');
    if (!f) return;
    const txt = await f.text();
    const m = lerCsv(txt);
    if (m.length < 2) return setErro('Planilha vazia.');
    const c = m[0].map((x) => {
      const k = x.trim().toLowerCase();
      return SINONIMOS[k] ?? k;
    });
    if (!c.includes('nome') || !c.includes('cracha')) return setErro('A planilha precisa das colunas "nome" e "cracha".');
    setCab(c);
    setLinhas(m.slice(1).map((l) => Object.fromEntries(c.map((k, i) => [k, (l[i] ?? '').trim()]))));
  }

  async function enviar() {
    setEnviando(true);
    const r = await api<NonNullable<typeof res>>('/api/admin/acoes', { method: 'POST', body: { acao: 'importar', linhas, criarFaltantes: criar, desativarAusentes: desativar } });
    setEnviando(false);
    if (!r.ok) return setErro(r.j.erro || 'Erro.');
    setRes(r.j);
    aoMudar();
  }

  return (
    <section className="painel-sec">
      <h2>Importar colaboradores por planilha</h2>
      <p className="meta">
        Salve do Excel como <strong>CSV</strong>. Colunas: nome, cracha, matricula, setor, area (se o setor tiver), turno, email, telefone, nascimento (DD/MM/AAAA), ativo.
        Quem já existe (mesmo crachá) é atualizado. Com milhares de pessoas, prefira a sincronização automática pela API.
      </p>
      <button
        className="btn mini contorno"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => baixarArquivo('modelo-colaboradores.csv', '﻿' + COLUNAS.join(';') + '\r\nJoão Pereira;10482;000123;Biodiesel;Produção;1º Turno;joao@email.com;5565999999999;15/04/1990;sim\r\n')}
      >
        Baixar planilha modelo
      </button>
      <label className="campo">Arquivo CSV
        <input type="file" accept=".csv,text/csv" onChange={(e) => ler(e.target.files?.[0])} style={{ height: 'auto', padding: 10 }} />
      </label>
      {erro && <div className="aviso erro">{erro}</div>}
      {linhas.length > 0 && !res && (
        <>
          <div className="aviso info">{linhas.length} linha(s) lidas. Prévia:</div>
          <div className="rolagem">
            <table className="tabela compacta">
              <thead><tr>{cab.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{linhas.slice(0, 5).map((l, i) => <tr key={i}>{cab.map((c) => <td key={c} className="nw">{l[c]}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <label className="check"><input type="checkbox" checked={criar} onChange={(e) => setCriar(e.target.checked)} /> Criar setores e turnos que ainda não existem</label>
          <label className="check"><input type="checkbox" checked={desativar} onChange={(e) => setDesativar(e.target.checked)} /> Desativar quem não está na planilha (use só com a lista completa da empresa)</label>
          <button className="btn pequeno" style={{ alignSelf: 'flex-start' }} disabled={enviando} onClick={enviar}>{enviando ? 'Importando…' : `Importar ${linhas.length} colaborador(es)`}</button>
        </>
      )}
      {res && (
        <>
          <div className={`aviso ${res.erros.length ? 'alerta' : 'ok'}`}>
            {res.criados} criado(s), {res.atualizados} atualizado(s){res.desativados ? `, ${res.desativados} desativado(s)` : ''}. {res.erros.length ? `${res.erros.length} linha(s) com problema:` : ''}
            {desativar && res.erros.length > 0 && ' Nenhum colaborador foi desativado porque houve erros.'}
          </div>
          {res.erros.length > 0 && (
            <div className="rolagem">
              <table className="tabela compacta">
                <thead><tr><th>Linha</th><th>Crachá</th><th>Problema</th></tr></thead>
                <tbody>{res.erros.slice(0, 200).map((e, i) => <tr key={i}><td>{e.linha}</td><td>{e.cracha}</td><td>{e.erro}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
