// Lê um JSON que chega aos pedaços (streaming) e entrega cada item de uma lista assim que ele fecha,
// sem esperar o fim da resposta. Serve para saídas no formato { "lista": [ {...}, {...} ] }, com itens sem
// objeto dentro de objeto além do que o próprio JSON.parse resolve: o leitor só conta chaves fora de texto.
export function leitorDeItens(aoFechar: (item: unknown) => void) {
  let profundidade = 0;
  let emTexto = false;
  let escapado = false;
  let atual = "";
  return (pedaco: string) => {
    for (const c of pedaco) {
      if (profundidade >= 2) atual += c;
      if (emTexto) {
        if (escapado) escapado = false;
        else if (c === "\\") escapado = true;
        else if (c === '"') emTexto = false;
        continue;
      }
      if (c === '"') emTexto = true;
      else if (c === "{") {
        profundidade++;
        // Profundidade 1 é o objeto de fora; 2 é o começo de um item da lista.
        if (profundidade === 2) atual = "{";
      } else if (c === "}") {
        profundidade--;
        if (profundidade === 1) {
          try {
            aoFechar(JSON.parse(atual));
          } catch {
            // Item ilegível: quem chama percebe pela contagem no fim.
          }
          atual = "";
        }
      }
    }
  };
}
