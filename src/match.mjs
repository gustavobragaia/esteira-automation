// Motor de casamento Shopee -> Shopify.
//
// Regra central: só escreve na Shopify quando a identificação é única.
// Qualquer ambiguidade vai para revisão humana, nunca para um palpite.

export function normNome(s) {
  if (!s) return "";
  return String(s)
    // e-mail colado no nome (Chomps, #180695: "Leonardo ... sardinhasleo@yahoo.com.br"
    // na planilha, cortado em ".com.b" na Shopee): não é parte do nome
    .replace(/\S*@\S*/g, " ")
    // apóstrofo junta, não separa: "Sant'ana" é "Santana" na Shopee (#174981)
    .replace(/['’‘`´ʼ]/g, "")
    // nome grudado na planilha: "Carlos EduardoMafraCavalcanti" — a Shopee
    // tem "Carlos Eduardo Mafra Cavalcanti". Minúscula seguida de maiúscula
    // é fronteira de palavra (antes de tirar acento e caixa).
    .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // tira acento
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Palavras de ligação não contam: "José Vandeira e Silva" é "José Vandeira Silva".
const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e", "d"]);
export const palavrasDoNome = (s) => normNome(s).split(" ").filter((w) => w && !LIGACAO.has(w));

/**
 * Os dois nomes podem ser a mesma pessoa?
 *
 *   "igual"   — as mesmas palavras (fora "de", "da", "e"…).
 *   "parcial" — um é o outro sem algum nome do meio: o primeiro nome e o
 *               último sobrenome iguais, e todas as palavras do mais curto
 *               aparecem no mais longo, na mesma ordem. "Dorival Gonçalves"
 *               e "Dorival Fernandes Gonçalves" (Esparta, 01/12/2026).
 *   null      — outra pessoa.
 *
 * NÃO é "bateu dois nomes": "Maria Silva" e "Maria Souza Lima" não casam, e
 * um nome de uma palavra só não casa parcialmente com nada. Quem chama ainda
 * exige mais (um cliente só na conta, valor que confere): parcial é indício,
 * não prova.
 */
export function nomeCompativel(a, b) {
  const x = palavrasDoNome(a), y = palavrasDoNome(b);
  if (!x.length || !y.length) return null;
  if (x.join(" ") === y.join(" ")) return "igual";
  const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
  if (curto.length < 2 || curto.length === longo.length) return null;
  if (curto[0] !== longo[0] || curto.at(-1) !== longo.at(-1)) return null;
  let i = 0;
  for (const w of longo) if (w === curto[i]) i++;
  return i === curto.length ? "parcial" : null;
}

export function normProduto(s) {
  if (!s) return "";
  return normNome(s).replace(/\b(cor|tam|tamanho)\b.*$/, "").trim();
}

const centavos = (v) => (v == null ? null : Math.round(Number(v) * 100));

/**
 * @param alvo    pedido lido na Shopee  { nome, valor, produto, unidades }
 * @param abertos pedidos da Shopify ainda sem rastreio
 * @param opts    { usarValor, usarProduto }
 * @returns { decisao: "unico"|"ambiguo"|"nenhum", pedido?, candidatos, criterio }
 */
export function casar(alvo, abertos, opts = {}) {
  const { usarValor = true, usarProduto = true } = opts;

  const nome = normNome(alvo.nome);
  if (!nome) return { decisao: "nenhum", candidatos: 0, criterio: "sem-nome" };

  let c = abertos.filter((p) => normNome(p.nome) === nome);
  if (c.length === 0) return { decisao: "nenhum", candidatos: 0, criterio: "nome" };
  if (c.length === 1) return { decisao: "unico", pedido: c[0], candidatos: 1, criterio: "nome" };

  // empate no nome -> tenta o valor pago
  if (usarValor && centavos(alvo.valor) != null) {
    const porValor = c.filter((p) => centavos(p.valor) === centavos(alvo.valor));
    if (porValor.length === 1)
      return { decisao: "unico", pedido: porValor[0], candidatos: c.length, criterio: "nome+valor" };
    if (porValor.length > 0) c = porValor;
  }

  // ainda empatado -> tenta o produto
  if (usarProduto && alvo.produto) {
    const prod = normProduto(alvo.produto);
    const porProduto = c.filter((p) => normProduto(p.produto) === prod);
    if (porProduto.length === 1)
      return { decisao: "unico", pedido: porProduto[0], candidatos: c.length, criterio: "nome+valor+produto" };
    if (porProduto.length > 0) c = porProduto;
  }

  return { decisao: "ambiguo", candidatos: c.length, criterio: "esgotado" };
}
