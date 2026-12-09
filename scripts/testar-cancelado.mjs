// Compra cancelada na Shopee — Chomps, 08/12/2026.
//
// O robô só olhava se havia código. Compra cancelada e reembolsada não tem,
// e o pedido ficava em "aguardando a Shopee" para sempre (#173083 e outros,
// 12 a 14 dias). Agora é "cancelado na Shopee", na conferência.
//
// Nomes inventados: nenhum cliente de verdade aqui.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "esteira-cancelado-"));
process.env.TRABALHO_DIR = dir; process.env.ESTADO_DIR = join(dir, "estado");
process.env.REGISTRO_ESCRITAS = join(dir, "escritas.json");
// Recurso pago, desligado por padrão: o teste liga, e no fim confere que
// desligado é o comportamento antigo.
process.env.ALERTA_CANCELADOS = "1";

const ok = (c, m) => console.log(c ? `  \x1b[32m✓\x1b[0m ${m}` : `  \x1b[31m✗ ${m}\x1b[0m`) || c;
const sec = (t) => console.log(`\n\x1b[1m${t}\x1b[0m`);
let tudo = true;

const { extrairPedido } = await import("../src/shopee.mjs");
const { conciliar, MOTIVOS } = await import("../src/conciliar.mjs");

sec("extrairPedido lê o cancelamento");
const bruto = (label, codigo) => ({ data: {
  status: { status_label: { text: label } },
  address: { shipping_name: "Ana Fictícia Prado", shipping_address: "Rua X, 01000-000" },
  info_card: { order_id: 1, final_total: 4999000 },
  pc_shipping: { forder_shipping_info_list: codigo ? [{ tracking_number: codigo }] : [] } } });
tudo &= ok(extrairPedido(bruto("label_order_cancelled")).cancelado === true, "label_order_cancelled → cancelado");
tudo &= ok(extrairPedido(bruto("label_on_the_way", "BR000FICT1")).cancelado === false, "a caminho → não cancelado");
tudo &= ok(extrairPedido(bruto("label_to_ship")).cancelado === false, "a enviar → não cancelado");

const compra = (nome, valor, codigo, cancelado = false) =>
  ({ nome, valor, codigos: codigo ? [codigo] : [], cep: "01000000", cancelado });
const rodar = (pedidos, compras, outras = []) =>
  conciliar([{ conta: 10, pedidos }], new Map([[10, compras], ...outras])).linhas;
const linha = (nome, valor) => ({ pedido: "Pedido #900001", nome, valor });

sec("cancelada sozinha: vai para a conferência, não fica aguardando");
let [l] = rodar([linha("Ana Fictícia Prado", 49.99)], [compra("Ana Fictícia Prado", 49.99, null, true)]);
tudo &= ok(l.estado === "cancelado", `estado "cancelado" (veio ${l.estado})`);
tudo &= ok(l.motivo?.codigo === "cancelado-na-shopee" && l.motivo.grupo === "precisa",
  "motivo cancelado-na-shopee, no grupo que pede decisão");
tudo &= ok(MOTIVOS["cancelado-na-shopee"].rotulo === "cancelado na Shopee", "rótulo legível");

sec("nome incompleto também vale para a cancelada");
[l] = rodar([linha("Ana Maria Fictícia Prado", 49.99)], [compra("Ana Prado", 49.99, null, true)]);
tudo &= ok(l.estado === "cancelado", `"Ana Prado" cancelada explica "Ana Maria Fictícia Prado" (veio ${l.estado})`);

sec("cliente comprou de novo: a compra nova vale");
[l] = rodar([linha("Ana Fictícia Prado", 49.99)],
  [compra("Ana Fictícia Prado", 49.99, null, true), compra("Ana Fictícia Prado", 49.99, "BR000FICT2")]);
tudo &= ok(l.estado === "ok" && l.codigo === "BR000FICT2", `casa com a recompra (veio ${l.estado} ${l.codigo})`);
[l] = rodar([linha("Ana Fictícia Prado", 49.99)],
  [compra("Ana Fictícia Prado", 49.99, null, true), compra("Ana Fictícia Prado", 49.99, null)]);
tudo &= ok(l.estado === "sem-codigo", "recompra ainda sem código: aguardando, como sempre");

sec("cancelada COM código não é escrita");
[l] = rodar([linha("Ana Fictícia Prado", 49.99)], [compra("Ana Fictícia Prado", 49.99, "BR000FICT3", true)]);
tudo &= ok(l.estado === "cancelado" && !l.codigo, `o código da compra cancelada não vai para a loja (veio ${l.estado})`);

sec("cancelada não empata com a compra boa");
[l] = rodar([linha("Ana Fictícia Prado", 49.99)],
  [compra("Ana Fictícia Prado", 30, "BR000FICT4", true), compra("Ana Fictícia Prado", 49.99, "BR000FICT5")]);
tudo &= ok(l.estado === "ok" && l.codigo === "BR000FICT5", `sem "dois candidatos" (veio ${l.estado})`);

sec("recompra em outra conta aparece como sugestão");
[l] = rodar([linha("Ana Fictícia Prado", 49.99)], [compra("Ana Fictícia Prado", 49.99, null, true)],
  [[11, [compra("Ana Fictícia Prado", 49.99, "BR000FICT6")]]]);
tudo &= ok(l.estado === "cancelado" && l.motivo.sugestoes?.[0]?.conta === 11, "sugere a conta 11");
[l] = rodar([linha("Ana Fictícia Prado", 49.99)], [],
  [[11, [compra("Ana Fictícia Prado", 49.99, null, true)]]]);
tudo &= ok(l.estado === "nao-achado" && !l.motivo.sugestoes, "compra cancelada em outra conta não vira sugestão");

sec("outro cliente cancelado não confunde");
[l] = rodar([linha("Ana Fictícia Prado", 49.99)], [compra("Bruno Fictício Lima", 49.99, null, true)]);
tudo &= ok(l.estado === "nao-achado", "continua \"não achado na conta\"");

sec("desligado (padrão): comportamento anterior à 0.1.26");
delete process.env.ALERTA_CANCELADOS;
[l] = rodar([linha("Ana Fictícia Prado", 49.99)], [compra("Ana Fictícia Prado", 49.99, null, true)]);
tudo &= ok(l.estado === "sem-codigo" && l.motivo?.codigo === "sem-rastreio-ainda",
  `cancelada fica em "ainda sem rastreio", como antes (veio ${l.estado})`);

console.log(tudo ? "\n\x1b[32m\x1b[1m  cancelado na Shopee: ok\x1b[0m" : "\n\x1b[31m\x1b[1m  cancelado na Shopee: FALHOU\x1b[0m");
process.exit(tudo ? 0 : 1);
