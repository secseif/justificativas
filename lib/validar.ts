import 'server-only';
import type { Campo } from './admin-campos';
import { listaEmails } from './email';
import { RE_DATA, RE_HORA, RE_UUID } from './http';

/** Valida e normaliza os campos de um cadastro. parcial = só os enviados (edição). */
export function validarCampos(campos: Campo[], corpo: Record<string, unknown>, parcial: boolean) {
  const dados: Record<string, unknown> = {};
  for (const c of campos) {
    if (!(c.nome in corpo)) {
      if (!parcial && c.obrigatorio) return { erro: `Preencha: ${c.rotulo}.` };
      continue;
    }
    const v = corpo[c.nome];
    const vazio = v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
    if (vazio) {
      if (c.obrigatorio) return { erro: `Preencha: ${c.rotulo}.` };
      dados[c.nome] = c.tipo === 'bool' ? false : null;
      continue;
    }
    const s = typeof v === 'string' ? v.trim() : v;
    switch (c.tipo) {
      case 'texto':
        dados[c.nome] = String(s).slice(0, 200);
        break;
      case 'textoLongo':
        dados[c.nome] = String(s).slice(0, 8000);
        break;
      case 'email': {
        const e = String(s).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { erro: `E-mail inválido em ${c.rotulo}.` };
        dados[c.nome] = e;
        break;
      }
      case 'emails': {
        const l = listaEmails(String(s));
        if (!l.length) return { erro: `E-mail inválido em ${c.rotulo}.` };
        dados[c.nome] = l.join(', ');
        break;
      }
      case 'url':
        if (!/^https:\/\/[^\s]+$/.test(String(s))) return { erro: `${c.rotulo}: use um endereço https://` };
        dados[c.nome] = String(s).slice(0, 1000);
        break;
      case 'telefone': {
        const t = String(s).replace(/\D/g, '');
        if (t.length < 12 || t.length > 15) return { erro: `${c.rotulo}: use DDI + DDD + número (ex.: 5565999999999).` };
        dados[c.nome] = t;
        break;
      }
      case 'bool':
        dados[c.nome] = s === true || s === 'true';
        break;
      case 'hora':
        if (!RE_HORA.test(String(s).slice(0, 5))) return { erro: `${c.rotulo}: hora inválida.` };
        dados[c.nome] = String(s).slice(0, 5);
        break;
      case 'data':
        if (!RE_DATA.test(String(s))) return { erro: `${c.rotulo}: data inválida.` };
        dados[c.nome] = String(s);
        break;
      case 'inteiro':
      case 'numero': {
        const n = Number(String(s).replace(',', '.'));
        if (!Number.isFinite(n) || (c.tipo === 'inteiro' && !Number.isInteger(n))) return { erro: `${c.rotulo}: número inválido.` };
        if ((c.min !== undefined && n < c.min) || (c.max !== undefined && n > c.max))
          return { erro: `${c.rotulo}: entre ${c.min} e ${c.max}.` };
        dados[c.nome] = n;
        break;
      }
      case 'cor':
        if (!/^#[0-9A-Fa-f]{6}$/.test(String(s))) return { erro: `${c.rotulo}: cor inválida.` };
        dados[c.nome] = String(s);
        break;
      case 'ref':
        if (!RE_UUID.test(String(s))) return { erro: `${c.rotulo}: seleção inválida.` };
        dados[c.nome] = String(s);
        break;
      case 'enum':
        if (!c.opcoes?.some((o) => o.valor === s)) return { erro: `${c.rotulo}: opção inválida.` };
        dados[c.nome] = s;
        break;
      case 'lista': {
        const arr = (Array.isArray(s) ? s : String(s).split(',')).map((x) => String(x).trim()).filter(Boolean);
        const validos = c.opcoes ? arr.filter((x) => c.opcoes!.some((o) => o.valor === x)) : arr;
        if (c.obrigatorio && !validos.length) return { erro: `Escolha ao menos uma opção em ${c.rotulo}.` };
        dados[c.nome] = validos.length ? [...new Set(validos)] : null;
        break;
      }
    }
  }
  return { dados };
}
