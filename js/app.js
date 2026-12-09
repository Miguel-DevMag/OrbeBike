// =========================================================
// OrbeBike — arquivo principal
// Controla a troca de telas (navegação), o login e o PWA.
// As telas são trocadas pelo endereço depois do "#":
//   #mapa, #estacao/3, #confirmar/OB-101, #aluguel ...
// =========================================================
import { db } from "./supabase.js";
import { $ } from "./util.js";
import { iniciarAuth, telaPerfil } from "./auth.js";
import { telaMapa, telaEstacao } from "./mapa.js";
import {
  buscarAluguelAtivo, iniciarAluguelTelas, telaConfirmar, telaAluguel, sairTelaAluguel,
  telaDevolucao, telaPagamento, telaRecibo, telaHistorico,
} from "./aluguel.js";

// Estado compartilhado do app
export const estado = { sessao: null, aluguelAtivo: null };

// O que fazer ao entrar (e sair) de cada tela
const telas = {
  mapa: telaMapa,
  estacao: telaEstacao,
  confirmar: telaConfirmar,
  aluguel: telaAluguel,
  devolucao: telaDevolucao,
  pagamento: telaPagamento,
  recibo: telaRecibo,
  historico: telaHistorico,
  perfil: telaPerfil,
};
const aoSair = { aluguel: sairTelaAluguel };
const TELAS_PUBLICAS = ["inicio", "login", "cadastro"];

let telaAtual = null;

export function irPara(destino) {
  if (location.hash === `#${destino}`) mostrarTela();
  else location.hash = destino;
}

async function mostrarTela() {
  const [nome, parametro] = decodeURIComponent(location.hash.slice(1) || "inicio").split("/");
  let destino = document.querySelector(`[data-tela="${CSS.escape(nome)}"]`) ? nome : "inicio";
  const logado = Boolean(estado.sessao);

  // Proteção: telas internas só com login; telas de entrada só sem login
  if (!logado && !TELAS_PUBLICAS.includes(destino)) destino = "inicio";
  if (logado && TELAS_PUBLICAS.includes(destino)) destino = "mapa";
  if (destino !== nome) history.replaceState(null, "", `#${destino}`);

  if (telaAtual && aoSair[telaAtual]) aoSair[telaAtual]();
  telaAtual = destino;

  document.querySelectorAll(".tela").forEach((t) => t.classList.toggle("ativa", t.dataset.tela === destino));
  $("#navegacao").hidden = !logado;
  document.body.classList.toggle("logado", logado); // no desktop, abre espaço para a barra lateral
  document.querySelectorAll(".navegacao a").forEach((a) => {
    const ativa = a.dataset.aba === destino ||
      (a.dataset.aba === "mapa" && ["estacao", "confirmar"].includes(destino)) ||
      (a.dataset.aba === "aluguel" && ["devolucao", "pagamento", "recibo"].includes(destino));
    a.classList.toggle("ativa", ativa);
    if (ativa) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);

  if (telas[destino]) {
    try { await telas[destino](parametro); }
    catch (erro) { console.error(erro); }
  }
}

// ---------- Início ----------
async function iniciar() {
  iniciarAuth();
  iniciarAluguelTelas();

  const { data } = await db.auth.getSession();
  estado.sessao = data.session;
  // Sem internet, não espera o banco (a biblioteca tenta por ~7 s) e abre com o que estiver salvo.
  // Se a consulta falhar mesmo assim, o app abre do mesmo jeito.
  if (estado.sessao && navigator.onLine) {
    await buscarAluguelAtivo().catch((e) => console.warn("Aluguel ativo indisponível:", e?.message || e));
  }

  db.auth.onAuthStateChange(async (evento, sessao) => {
    const estavaLogado = Boolean(estado.sessao);
    estado.sessao = sessao;
    if (evento === "SIGNED_OUT") {
      estado.aluguelAtivo = null;
      irPara("inicio");
    } else if (evento === "SIGNED_IN" && !estavaLogado) {
      await buscarAluguelAtivo().catch((e) => console.warn("Aluguel ativo indisponível:", e?.message || e));
      irPara("mapa");
    }
  });

  window.addEventListener("hashchange", mostrarTela);
  mostrarTela();
}

// ---------- Aviso de offline ----------
function atualizarConexao() { $("#aviso-offline").hidden = navigator.onLine; }
window.addEventListener("online", atualizarConexao);
window.addEventListener("offline", atualizarConexao);
atualizarConexao();

// ---------- PWA: Service Worker e instalação ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("Service Worker não registrado:", e));
  });
}

let pedidoInstalacao = null;
window.addEventListener("beforeinstallprompt", (evento) => {
  evento.preventDefault();          // guarda o pedido para mostrar no nosso botão
  pedidoInstalacao = evento;
  $("#botao-instalar").hidden = false;
});
$("#botao-instalar").addEventListener("click", async () => {
  if (!pedidoInstalacao) return;
  pedidoInstalacao.prompt();
  await pedidoInstalacao.userChoice;
  pedidoInstalacao = null;
  $("#botao-instalar").hidden = true;
});

iniciar();
