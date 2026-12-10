// "Novo desde a última vez": guarda no navegador quando este gestor abriu o painel pela última vez
let anterior: number | null = null;
let registrado: string | null = null;
const tocados = new Set<string>();

export function registrarVisita(gestorId: string) {
  if (registrado === gestorId) return; // só na abertura do painel
  registrado = gestorId;
  const chave = `painel:visto:${gestorId}`;
  try {
    const v = localStorage.getItem(chave);
    anterior = v ? Number(v) : null;
    localStorage.setItem(chave, String(Date.now()));
  } catch {
    anterior = null;
  }
}

/** O gestor mexeu neste pedido agora (não conta como "novo" para ele) */
export function marcarTocado(id: string) {
  tocados.add(id);
}

export function ehNovo(id: string, atualizadoEm?: string | null) {
  if (!anterior || !atualizadoEm || tocados.has(id)) return false;
  return new Date(atualizadoEm).getTime() > anterior;
}
