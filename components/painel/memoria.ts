/**
 * Cache em memória da sessão (não grava nada no aparelho). Serve para a troca de aba
 * ficar instantânea: a aba mostra na hora o que já havia carregado e confere em segundo
 * plano. É limpo ao sair (ver page.tsx), para não vazar dados entre usuários no mesmo PC.
 */
const loja = new Map<string, unknown>();

export const memoria = {
  ler<T>(chave: string): T | undefined {
    return loja.get(chave) as T | undefined;
  },
  gravar(chave: string, valor: unknown) {
    loja.set(chave, valor);
  },
  limpar() {
    loja.clear();
  },
};
