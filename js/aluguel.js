// =========================================================
// Aluguel: confirmar, andamento, devolução, pagamento,
// recibo, histórico e reportar problema (RF05 a RF09, RF11)
// As regras de negócio (RN01 a RN07) são aplicadas no BANCO,
// pelas funções iniciar_aluguel, finalizar_aluguel e
// reportar_problema. O app só mostra e envia os pedidos.
// =========================================================
import { db } from "./supabase.js";
import {
  $, criar, avisar, traduzirErro, carregando, moeda, duracao, dataHora,
  calcularValor, minutosDesde, nomeTipo, nomePagamento,
} from "./util.js";
import { estado, irPara } from "./app.js";
import { buscarEstacoes } from "./mapa.js";

// Consulta com os dados ligados: bike e estações de retirada/devolução
const CAMPOS_ALUGUEL = `
  id, inicio, fim, minutos, valor, forma_pagamento, status, problema_reportado,
  bike:bikes(codigo, tipo),
  retirada:estacoes!alugueis_estacao_retirada_fkey(nome),
  devolucao:estacoes!alugueis_estacao_devolucao_fkey(nome)`;

let temporizador = null;
let estacaoEscolhida = null; // { id, nome }
let ultimoReciboId = null;

export async function buscarAluguelAtivo() {
  const { data, error } = await db.from("alugueis").select(CAMPOS_ALUGUEL).eq("status", "ativo").maybeSingle();
  if (error) throw error;
  estado.aluguelAtivo = data;
  return data;
}

export function iniciarAluguelTelas() {
  // ---------- Confirmar e iniciar aluguel ----------
  $("#form-confirmar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const erro = $(".erro", form);
    const botao = $("button[type=submit]", form);
    const codigo = form.codigo.value.trim().toUpperCase();

    erro.textContent = "";
    if (!/^OB-\d{3}$/.test(codigo)) return (erro.textContent = "Código inválido. O formato é OB-000.");

    carregando(botao, true, "Desbloqueando...");
    const { error } = await db.rpc("iniciar_aluguel", { p_codigo: codigo });
    if (error) { carregando(botao, false); return (erro.textContent = traduzirErro(error)); }
    await buscarAluguelAtivo();
    carregando(botao, false);
    form.reset();
    avisar(`Bike ${codigo} desbloqueada. Boa pedalada!`);
    irPara("aluguel");
  });

  // ---------- Reportar problema ----------
  $("#form-problema").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const erro = $(".erro", form);
    const botao = $("button[type=submit]", form);
    const descricao = form.descricao.value.trim();

    erro.textContent = "";
    if (descricao.length < 3) return (erro.textContent = "Descreva o problema.");
    carregando(botao, true, "Enviando...");
    const { error } = await db.rpc("reportar_problema", { p_descricao: descricao });
    carregando(botao, false);
    if (error) return (erro.textContent = traduzirErro(error));
    form.reset();
    form.closest("details").open = false;
    avisar("Problema registrado. A bike irá para manutenção após a devolução.");
  });

  // ---------- Devolução: escolher estação ----------
  $("#lista-devolucao").addEventListener("change", (e) => {
    if (e.target.name !== "estacao") return;
    estacaoEscolhida = { id: Number(e.target.value), nome: e.target.dataset.nome };
    $("#botao-ir-pagamento").disabled = false;
  });
  $("#botao-ir-pagamento").addEventListener("click", () => {
    if (estacaoEscolhida) irPara("pagamento");
  });

  // ---------- Pagamento e encerramento ----------
  $("#form-pagamento").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const erro = $(".erro", form);
    const botao = $("button[type=submit]", form);
    const forma = form.forma.value;

    erro.textContent = "";
    if (!estacaoEscolhida) return irPara("devolucao");

    carregando(botao, true, "Processando pagamento...");
    const { data, error } = await db.rpc("finalizar_aluguel", { p_estacao_id: estacaoEscolhida.id, p_forma_pagamento: forma });
    carregando(botao, false);
    if (error) return (erro.textContent = traduzirErro(error));

    ultimoReciboId = data.id;
    estado.aluguelAtivo = null;
    estacaoEscolhida = null;
    irPara("recibo");
  });
}

// ---------- TELA: confirmar ----------
export function telaConfirmar(codigo) {
  if (estado.aluguelAtivo) { avisar("Você já tem um aluguel em andamento."); return irPara("aluguel"); }
  const form = $("#form-confirmar");
  $(".erro", form).textContent = "";
  form.codigo.value = codigo ? decodeURIComponent(codigo).toUpperCase().slice(0, 10) : "";
  if (!codigo) form.codigo.focus();
}

// ---------- TELA: aluguel em andamento ----------
export async function telaAluguel() {
  try { await buscarAluguelAtivo(); } catch (erro) { avisar(traduzirErro(erro), "erro"); }
  const aluguel = estado.aluguelAtivo;
  $("#aluguel-vazio").hidden = Boolean(aluguel);
  $("#aluguel-ativo").hidden = !aluguel;
  if (!aluguel) return;

  $("#aluguel-bike").textContent = aluguel.bike.codigo;
  const etiqueta = $("#aluguel-tipo");
  etiqueta.textContent = nomeTipo(aluguel.bike.tipo);
  etiqueta.className = `etiqueta ${aluguel.bike.tipo}`;
  $("#aluguel-retirada").textContent = aluguel.retirada?.nome ?? "";

  const atualizar = () => {
    const segundos = (Date.now() - new Date(aluguel.inicio).getTime()) / 1000;
    $("#cronometro").textContent = duracao(segundos);
    $("#valor-parcial").textContent = moeda(calcularValor(minutosDesde(aluguel.inicio), aluguel.bike.tipo));
  };
  atualizar();
  clearInterval(temporizador);
  temporizador = setInterval(atualizar, 1000);
}
export function sairTelaAluguel() { clearInterval(temporizador); temporizador = null; }

// ---------- TELA: devolução ----------
export async function telaDevolucao() {
  if (!estado.aluguelAtivo) await buscarAluguelAtivo().catch(() => {});
  if (!estado.aluguelAtivo) return irPara("aluguel");

  const lista = $("#lista-devolucao");
  const erro = $(".erro", lista.parentElement);
  erro.textContent = "";
  estacaoEscolhida = null;
  $("#botao-ir-pagamento").disabled = true;
  lista.replaceChildren(criar("li", { classe: "texto-secundario", texto: "Carregando estações..." }));

  try {
    const estacoes = await buscarEstacoes();
    lista.replaceChildren();
    for (const e of estacoes) {
      const lotada = e.vagas_livres <= 0;
      const radio = criar("input", { atributos: { type: "radio", name: "estacao", value: e.id, "data-nome": e.nome } });
      radio.disabled = lotada;
      lista.append(criar("li", {}, [
        criar("label", { classe: "opcao-estacao" }, [
          radio,
          criar("div", { classe: "item-cartao" }, [
            criar("div", { classe: "info" }, [
              criar("span", { classe: "titulo", texto: e.nome }),
              criar("span", { classe: "sub", texto: e.endereco }),
            ]),
            criar("div", { classe: "contador", texto: lotada ? "0" : e.vagas_livres }, [criar("small", { texto: lotada ? "lotada" : "vagas" })]),
          ]),
        ]),
      ]));
    }
  } catch (e) {
    lista.replaceChildren();
    erro.textContent = traduzirErro(e);
  }
}

// ---------- TELA: pagamento ----------
export function telaPagamento() {
  const aluguel = estado.aluguelAtivo;
  if (!aluguel || !estacaoEscolhida) return irPara(aluguel ? "devolucao" : "aluguel");
  const form = $("#form-pagamento");
  $(".erro", form).textContent = "";
  const minutos = minutosDesde(aluguel.inicio);
  $("#pagamento-estacao").textContent = estacaoEscolhida.nome;
  $("#pagamento-tempo").textContent = `${minutos} min`;
  $("#pagamento-valor").textContent = moeda(calcularValor(minutos, aluguel.bike.tipo));
}

// ---------- TELA: recibo ----------
export async function telaRecibo() {
  const lista = $("#recibo-detalhes");
  lista.replaceChildren();
  let consulta = db.from("alugueis").select(CAMPOS_ALUGUEL).eq("status", "finalizado");
  consulta = ultimoReciboId ? consulta.eq("id", ultimoReciboId) : consulta.order("fim", { ascending: false }).limit(1);
  const { data, error } = await consulta.maybeSingle();
  if (error || !data) return irPara("historico");

  const linhas = [
    ["Bike", `${data.bike.codigo} (${nomeTipo(data.bike.tipo)})`],
    ["Retirada", data.retirada?.nome],
    ["Devolução", data.devolucao?.nome],
    ["Início", dataHora(data.inicio)],
    ["Fim", dataHora(data.fim)],
    ["Tempo", `${data.minutos} min`],
    ["Pagamento", nomePagamento(data.forma_pagamento)],
  ];
  for (const [rotulo, valor] of linhas) lista.append(criar("dt", { texto: rotulo }), criar("dd", { texto: valor ?? "" }));
  lista.append(criar("dt", { texto: "Total" }), criar("dd", { classe: "total", texto: moeda(data.valor) }));
}

// ---------- TELA: histórico ----------
export async function telaHistorico() {
  const lista = $("#lista-historico");
  const resumo = $("#historico-resumo");
  lista.replaceChildren(criar("li", { classe: "texto-secundario", texto: "Carregando..." }));
  resumo.textContent = "";

  const { data, error } = await db.from("alugueis").select(CAMPOS_ALUGUEL)
    .eq("status", "finalizado").order("inicio", { ascending: false }).limit(50);
  lista.replaceChildren();
  if (error) return lista.append(criar("li", { classe: "erro", texto: traduzirErro(error) }));
  if (!data.length) return lista.append(criar("li", { classe: "vazio", texto: "Você ainda não fez nenhum aluguel." }));

  const totalMin = data.reduce((s, a) => s + a.minutos, 0);
  const totalValor = data.reduce((s, a) => s + Number(a.valor), 0);
  resumo.textContent = `${data.length} aluguéis · ${totalMin} min pedalados · ${moeda(totalValor)} no total`;

  for (const a of data) {
    lista.append(criar("li", { classe: "item-cartao" }, [
      criar("div", { classe: "info" }, [
        criar("span", { classe: "titulo", texto: `${a.retirada?.nome ?? ""} → ${a.devolucao?.nome ?? ""}` }),
        criar("span", { classe: "sub", texto: `${dataHora(a.inicio)} · ${a.bike.codigo} · ${a.minutos} min · ${nomePagamento(a.forma_pagamento)}` }),
      ]),
      criar("div", { classe: "contador", texto: moeda(a.valor) }),
    ]));
  }
}
