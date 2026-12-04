// Nome incompleto e upsell — call da Esparta, 01/12/2026.
//
// 1. A planilha tinha "Fulano Sobrenome-do-meio Sobrenome" e a Shopee só
//    "Fulano Sobrenome". O casamento exigia o nome idêntico: virava
//    "não achado na conta" (boa parte dos 118 pendentes deles).
// 2. Upsell: o cliente fecha o pedido e compra mais logo depois — DOIS
//    pedidos na Shopify, UMA compra na Shopee. Os dois levam o mesmo rastreio.
//
// Nomes inventados: nenhum cliente de verdade aqui.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "esteira-nome-"));
process.env.TRABALHO_DIR = dir; process.env.ESTADO_DIR = join(dir, "estado");
process.env.REGISTRO_ESCRITAS = join(dir, "escritas.json");

const ok = (c, m) => console.log(c ? `  \x1b[32m✓\x1b[0m ${m}` : `  \x1b[31m✗ ${m}\x1b[0m`) || c;
const sec = (t) => console.log(`\n\x1b[1m${t}\x1b[0m`);
let tudo = true;

const { nomeCompativel } = await import("../src/match.mjs");
const { conciliar } = await import("../src/conciliar.mjs");
const linha = (pedido, nome, valor) => ({ pedido: `Pedido #${pedido}`, nome, valor });
const compra = (nome, valor, codigo, cep = "01000000") => ({ nome, valor, codigos: codigo ? [codigo] : [], cep });
const rodar = (conta, pedidos, compras) => conciliar([{ conta, pedidos }], new Map([[conta, compras]])).linhas;
const de = (linhas, num) => linhas.filter((l) => l.p.pedido === `Pedido #${num}`);

sec("nomeCompativel: quando dois nomes podem ser a mesma pessoa");
for (const [a, b, esperado] of [
  ["Otávio Ramalho Bezerra", "Otavio Bezerra", "parcial"],
  ["Celso Bezerra", "Celso Andrade da Rocha Bezerra", "parcial"],
  ["Lia Torres e Prado", "LIA TORRES PRADO", "igual"],
  ["Lia Prado", "Lia Torres Mota", null],          // só o primeiro nome bate
  ["Lia", "Lia Prado", null],                       // uma palavra não basta
  ["Lia Torres Prado", "Lia Prado Torres", null],   // ordem trocada
  ["Lia Prado", "Ana Prado", null],
]) tudo &= ok(nomeCompativel(a, b) === esperado, `"${a}" × "${b}" → ${esperado}`);

sec("1. nome incompleto, uma compra, o valor confere → casa");
{
  const [l] = rodar(207, [linha(9001, "Otávio Ramalho Bezerra", 89.9)], [compra("Otavio Bezerra", 89.9, "BR2600000000011")]);
  tudo &= ok(l.estado === "ok-valor" && l.codigo === "BR2600000000011", `casou (${l.estado})`);
  tudo &= ok(l.nomeParcial === true, "e fica marcado que foi por nome parcial");
  tudo &= ok(!l.motivo, "não vai para a conferência");
}

sec("2. nome incompleto, mas o valor NÃO confere → a pessoa decide, vendo o nome");
{
  const [l] = rodar(207, [linha(9002, "Otávio Ramalho Bezerra", 89.9)], [compra("Otavio Bezerra", 54.3, "BR2600000000022")]);
  tudo &= ok(l.estado === "parecido" && !l.codigo, `não escreve sozinho (${l.estado})`);
  tudo &= ok(l.motivo?.codigo === "nome-parecido" && l.motivo.grupo === "precisa", "vai para \"Precisa de você\" como nome parecido");
  tudo &= ok(/"Otavio Bezerra"/.test(l.motivo?.texto ?? ""), "o texto mostra o nome que está na Shopee");
  tudo &= ok(l.motivo?.candidatos?.[0]?.codigos?.[0] === "BR2600000000022", "com o rastreio para escolher");
}

sec("3. nome incompleto que serve a DUAS pessoas na conta → não chuta");
{
  const [l] = rodar(207, [linha(9003, "Lia Prado", 40)],
    [compra("Lia Torres Prado", 40, "BR2600000000033"), compra("Lia Mota Prado", 40, "BR2600000000044")]);
  tudo &= ok(l.estado === "nao-achado" && !l.codigo, `continua "não achado" (${l.estado})`);
}

sec("4. outro nome → continua não achado");
{
  const [l] = rodar(207, [linha(9004, "Lia Prado", 40)], [compra("Lia Torres Mota", 40, "BR2600000000055")]);
  tudo &= ok(l.estado === "nao-achado", `"Lia Prado" não casa com "Lia Torres Mota" (${l.estado})`);
}

sec("5. upsell: dois pedidos, uma compra, a soma bate → o mesmo rastreio nos dois");
{
  const l = rodar(207, [linha(9010, "Celso Andrade Bezerra", 60), linha(9011, "Celso Andrade Bezerra", 39.9)],
    [compra("Celso Andrade Bezerra", 99.9, "BR2600000000066")]);
  const a = de(l, 9010)[0], b = de(l, 9011)[0];
  tudo &= ok(a.estado === "ok-total" && b.estado === "ok-total", `os dois casam (${a.estado}, ${b.estado})`);
  tudo &= ok(a.codigo === "BR2600000000066" && b.codigo === "BR2600000000066", "com o mesmo rastreio");
  tudo &= ok(!a.motivo && !b.motivo, "nenhum vai para a conferência");
  tudo &= ok(a.mesmoRastreio?.length === 2, "e fica registrado que dividem o rastreio");
}

sec("6. upsell com nome incompleto (o caso da call)");
{
  const l = rodar(207, [linha(9020, "Otávio Ramalho Bezerra", 70), linha(9021, "Otávio Ramalho Bezerra", 30.5)],
    [compra("Otavio Bezerra", 100.5, "BR2600000000077")]);
  const a = de(l, 9020)[0], b = de(l, 9021)[0];
  tudo &= ok(a.codigo === "BR2600000000077" && b.codigo === "BR2600000000077",
    `os dois levam o rastreio (${a.estado}, ${b.estado})`);
}

sec("7. upsell em que a soma NÃO bate → nada é escrito sozinho");
{
  const l = rodar(207, [linha(9030, "Celso Andrade Bezerra", 60), linha(9031, "Celso Andrade Bezerra", 39.9)],
    [compra("Celso Andrade Bezerra", 80, "BR2600000000088")]);
  tudo &= ok(l.every((x) => !x.codigo && x.motivo?.grupo === "precisa"),
    `os dois ficam para a pessoa (${l.map((x) => x.estado).join(", ")})`);
}

sec("7b. pedido em várias linhas: valor repetido é o mesmo produto, valores diferentes somam (#172855)");
{
  const cep = "02000000";
  const l = rodar(207, [linha(9050, "Celso Bezerra", 100), linha(9050, "Celso Bezerra", 100), linha(9050, "Celso Bezerra", 100), linha(9050, "Celso Bezerra", 40)],
    [compra("Celso Bezerra", 40, "BR2600000000201", cep), compra("Celso Bezerra", 30, "BR2600000000202", cep),
     compra("Celso Bezerra", 50, "BR2600000000203", cep), compra("Celso Bezerra", 20, "BR2600000000204", cep)]);
  tudo &= ok(l.every((x) => x.codigo.split(" · ").length === 4 && !x.motivo),
    `as 4 linhas levam os 4 rastreios (${l.map((x) => x.estado).join(", ")})`);
  const { valorDoPedido } = await import("../src/conciliar.mjs");
  tudo &= ok(valorDoPedido([{ valor: 331.86 }, { valor: 331.86 }, { valor: 331.86 }, { valor: 140.25 }]) === 472.11, "331,86 ×3 + 140,25 = 472,11");
  tudo &= ok(valorDoPedido([{ valor: 97.09 }, { valor: 97.09 }]) === 97.09, "97,09 ×2 = 97,09");

  const l2 = rodar(207, [linha(9051, "Celso Bezerra", 100), linha(9051, "Celso Bezerra", 40)],
    [compra("Celso Bezerra", 40, "BR2600000000205", cep), compra("Celso Bezerra", 30, "BR2600000000206", cep),
     compra("Celso Bezerra", 55, "BR2600000000207", cep)]);
  tudo &= ok(l2.every((x) => x.estado !== "ok-partes" || x.codigo.split(" · ").length < 3) && l2.some((x) => x.motivo),
    `a soma não fecha → não escreve tudo junto (${l2.map((x) => x.estado).join(", ")})`);
}

sec("7c. apóstrofo e e-mail no nome (Chomps, 04/12)");
{
  tudo &= ok(nomeCompativel("Otávio Ramalho de Sant’ana", "Otavio Ramalho de Santana") === "igual", "Sant’ana = Santana");
  tudo &= ok(nomeCompativel("Lia Torres Prado liaprado@exemplo.com.br", "Lia Torres Prado liaprado@exemplo.com.b") === "igual",
    "e-mail colado (e cortado pela Shopee) não conta como nome");
  const [l] = rodar(207, [linha(9060, "Otávio Ramalho de Sant'ana", 71.86)], [compra("Otavio Ramalho de Santana", 71.86, "BR2600000000301")]);
  tudo &= ok(l.estado === "ok" && l.codigo === "BR2600000000301", `casa direto (${l.estado})`);
}

sec("7d. valor mesclado entre dois pedidos: uma compra, o mesmo rastreio nos dois");
{
  const g = "v:Pedido #9070+Pedido #9071:45.8";
  const mesc = (n) => ({ ...linha(n, "Celso Souza", 45.8), valorGrupo: g });
  const l = rodar(207, [mesc(9070), mesc(9071)],
    [compra("Celso Souza", 45.8, "BR2600000000401"), compra("Celso Souza", 31.9, "BR2600000000402")]);
  tudo &= ok(l.every((x) => x.codigo === "BR2600000000401" && !x.motivo),
    `os dois levam o rastreio de 45,80, mesmo com outra compra do mesmo nome (${l.map((x) => x.estado).join(", ")})`);
  // sem a mescla, dois pedidos de 45,80 e uma compra de 45,80 é dúvida de verdade
  const l2 = rodar(207, [linha(9072, "Celso Souza", 45.8), linha(9073, "Celso Souza", 45.8)], [compra("Celso Souza", 45.8, "BR2600000000403")]);
  tudo &= ok(l2.every((x) => !x.codigo), `sem mescla não escreve nos dois (${l2.map((x) => x.estado).join(", ")})`);
  const { valorDoPedido } = await import("../src/conciliar.mjs");
  tudo &= ok(valorDoPedido([mesc(9070), mesc(9071)]) === 45.8, "o total do grupo mesclado conta uma vez");

  // a planilha: a célula mesclada vira o grupo
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("PEDIDOS");
  ws.addRow(["DATA", "NÚMERO DO PEDIDO", "NOME DO CLIENTE", "VALOR PAGO", "CÓDIGO DE RASTREIO", "ONDE FOI FEITO O PEDIDO"]);
  ws.addRow(["30/11", "Pedido #9080", "Celso Souza", 46.99, null, "shopee 32"]);
  ws.addRow(["30/11", "Pedido #9081", "Celso Souza", null, null, "shopee 32"]);
  ws.addRow(["30/11", "Pedido #9082", "Lia Prado", 12, null, "shopee 32"]);
  ws.mergeCells("D2:D3");
  const arq = join(dir, "mesclada.xlsx"); await wb.xlsx.writeFile(arq);
  const { lerPendentes } = await import("../src/planilha.mjs");
  const ps = (await lerPendentes(arq)).contas.flatMap((c) => c.pedidos);
  const [a, b, c] = ["9080", "9081", "9082"].map((n) => ps.find((p) => p.pedido.endsWith(n)));
  tudo &= ok(a.valorGrupo && a.valorGrupo === b.valorGrupo && b.valor === 46.99 && !c.valorGrupo,
    "a planilha marca os dois pedidos da célula mesclada, e só eles");

  // e o grupo atravessa o dia na carteira
  const { guardarPendentes, pendentesAbertos } = await import("../src/armazenamento/index.mjs");
  guardarPendentes([{ pedido: "Pedido #9080", conta: 32, nome: "Celso Souza", valor: 46.99, valorGrupo: a.valorGrupo,
    motivo: { codigo: "ambiguo", grupo: "precisa" } }]);
  const { juntarPendentes } = await import("../src/ciclo.mjs");
  const volta = juntarPendentes([], pendentesAbertos()).flatMap((x) => x.pedidos).find((p) => p.pedido === "Pedido #9080");
  tudo &= ok(volta?.valorGrupo === a.valorGrupo, "o grupo volta no dia seguinte, pela carteira");
}

sec("8. a escrita aceita o nome incompleto na Shopify, e barra outro nome");
{
  let mutacoes = 0, nomeNaLoja = "Otavio Bezerra";
  globalThis.fetch = async (url, opcoes = {}) => {
    const corpo = JSON.parse(opcoes.body ?? "{}");
    const resp = (data) => new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
    if (/fulfillmentCreateV2/.test(corpo.query)) {
      mutacoes++;
      const t = corpo.variables.f.trackingInfo;
      return resp({ fulfillmentCreateV2: { userErrors: [], fulfillment: { id: "gid://F/" + mutacoes, status: "SUCCESS",
        trackingInfo: (t.numbers ?? [t.number]).map((n) => ({ number: n, url: "", company: t.company })) } } });
    }
    const nums = [...String(corpo.variables.q).matchAll(/name:(\d+)/g)].map((m) => m[1]);
    return resp({ orders: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: nums.map((n) => ({
      name: "#" + n, id: "gid://O/" + n, createdAt: "2026-12-01T10:00:00Z", displayFulfillmentStatus: "UNFULFILLED",
      shippingAddress: { name: nomeNaLoja, zip: "01000000" }, totalPriceSet: { shopMoney: { amount: "1" } },
      lineItems: { nodes: [] }, fulfillmentOrders: { nodes: [{ id: "gid://FO/" + n, status: "OPEN" }] } })) } });
  };
  const { escreverRastreios } = await import("../src/escrita.mjs");
  const conexao = { loja: "t.myshopify.com", modo: "token-fixo", accessToken: "x" };
  const contas = [{ conta: 207, pedidos: [linha(9040, "Otávio Ramalho Bezerra", 89.9)] }];
  const coletas = new Map([[207, [compra("Otávio Ramalho Bezerra", 89.9, "BR2600000000099")]]]);
  const r = await escreverRastreios(contas, coletas, { escrever: true, conexao });
  tudo &= ok(r.escritos === 1 && mutacoes === 1, `"Otavio Bezerra" na Shopify: escrito (${r.escritos})`);

  nomeNaLoja = "Otavio Cardoso";
  const contas2 = [{ conta: 207, pedidos: [linha(9041, "Otávio Ramalho Bezerra", 89.9)] }];
  const coletas2 = new Map([[207, [compra("Otávio Ramalho Bezerra", 89.9, "BR2600000000100")]]]);
  const r2 = await escreverRastreios(contas2, coletas2, { escrever: true, conexao });
  tudo &= ok(r2.escritos === 0 && r2.pendencias.some((p) => p.motivo?.codigo === "nome-nao-confere"),
    `"Otavio Cardoso" na Shopify: barrado como nome que não confere`);
}

console.log(tudo ? "\n\x1b[32m\x1b[1m  nome parcial e upsell: ok\x1b[0m\n" : "\n\x1b[31m\x1b[1m  nome parcial e upsell: FALHOU\x1b[0m\n");
process.exit(tudo ? 0 : 1);
