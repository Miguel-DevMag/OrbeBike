// =========================================================
// Mapa de estações e detalhe da estação (RF03, RF04)
// Mapa: MapLibre GL JS + OpenFreeMap (mapa vetorial gratuito,
// sem chave de API). Coordenadas no MapLibre: [longitude, latitude].
// =========================================================
import { db } from "./supabase.js";
import { $, criar, avisar, traduzirErro, nomeTipo, moeda, PRECO_MINUTO } from "./util.js";
import { estado } from "./app.js";
import { buscarPerfil } from "./auth.js";

const CENTRO_PADRAO = [-23.5445, -46.6230]; // [lat, lng] — Brás / centro de São Paulo
const ESTILO_MAPA = "https://tiles.openfreemap.org/styles/liberty"; // estilo do OpenFreeMap
const CHAVE_CACHE = "orbebike:estacoes";      // última lista, para mostrar offline

let mapa = null;
let marcadores = [];        // marcadores das estações (para apagar ao redesenhar)
let posicaoUsuario = null;  // [lat, lng]

// Distância em km entre dois pontos (fórmula de Haversine)
function distanciaKm([lat1, lon1], [lat2, lon2]) {
  const rad = (g) => (g * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const textoDistancia = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace(".", ",")} km`);

export async function buscarEstacoes() {
  const { data, error } = await db.from("estacoes_status").select("*").order("nome");
  if (error) throw error;
  try { localStorage.setItem(CHAVE_CACHE, JSON.stringify(data)); } catch { /* armazenamento cheio ou bloqueado */ }
  return data;
}

function estacoesDoCache() {
  try { return JSON.parse(localStorage.getItem(CHAVE_CACHE)) || []; } catch { return []; }
}

function criarMapa() {
  // Versão "CSP" do MapLibre: o worker vem do próprio site (compatível com o vercel.json)
  maplibregl.setWorkerUrl("/vendor/maplibre/maplibre-gl-csp-worker.js");

  mapa = new maplibregl.Map({
    container: "mapa",
    style: ESTILO_MAPA,
    center: [CENTRO_PADRAO[1], CENTRO_PADRAO[0]],
    zoom: 14,
    attributionControl: { compact: true }, // mostra os créditos do OpenFreeMap/OpenStreetMap
    cooperativeGestures: false,
  });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
  mapa.on("error", (e) => console.warn("Mapa:", e?.error?.message || e)); // ex.: sem internet

  // Localização do usuário (opcional: só se ele permitir)
  if ("geolocation" in navigator) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        posicaoUsuario = [pos.coords.latitude, pos.coords.longitude];
        const ponto = criar("div", { classe: "voce-aqui", atributos: { title: "Você está aqui", "aria-label": "Você está aqui" } });
        new maplibregl.Marker({ element: ponto }).setLngLat([posicaoUsuario[1], posicaoUsuario[0]]).addTo(mapa);
        telaMapa(); // reordena a lista por distância
      },
      () => {},
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  }
}

function desenharEstacoes(estacoes) {
  marcadores.forEach((m) => m.remove());
  marcadores = [];
  const lista = $("#lista-estacoes");
  lista.replaceChildren();
  const referencia = posicaoUsuario || CENTRO_PADRAO;

  const ordenadas = estacoes
    .map((e) => ({ ...e, km: distanciaKm(referencia, [e.latitude, e.longitude]) }))
    .sort((a, b) => a.km - b.km);

  for (const e of ordenadas) {
    // Marcador no mapa com o número de bikes livres.
    // O MapLibre move o elemento externo; o desenho fica no elemento interno.
    const elemento = criar("div", { classe: "marcador-ancora", atributos: { role: "button", "aria-label": `${e.nome}: ${e.bikes_livres} bikes livres` } }, [
      criar("div", { classe: `marcador${e.bikes_livres ? "" : " vazio-mapa"}` }, [criar("span", { texto: Number(e.bikes_livres) })]),
    ]);
    const popup = criar("div", { classe: "popup-estacao" }, [
      criar("strong", { texto: e.nome }),
      criar("span", { texto: `${e.bikes_livres} bikes livres · ${e.vagas_livres} vagas` }),
      criar("br"),
      criar("a", { texto: "Ver bikes", atributos: { href: `#estacao/${e.id}` } }),
    ]);
    const marcador = new maplibregl.Marker({ element: elemento, anchor: "bottom" })
      .setLngLat([e.longitude, e.latitude])
      .setPopup(new maplibregl.Popup({ offset: 30, closeButton: true }).setDOMContent(popup))
      .addTo(mapa);
    marcadores.push(marcador);

    // Item na lista abaixo do mapa
    lista.append(criar("li", {}, [
      criar("a", { classe: "item-cartao", atributos: { href: `#estacao/${e.id}` } }, [
        criar("div", { classe: "info" }, [
          criar("span", { classe: "titulo", texto: e.nome }),
          criar("span", { classe: "sub", texto: `${textoDistancia(e.km)} · ${e.endereco}` }),
        ]),
        criar("div", { classe: "contador", texto: e.bikes_livres }, [criar("small", { texto: "livres" })]),
      ]),
    ]));
  }
}

export async function telaMapa() {
  if (!mapa) criarMapa();
  setTimeout(() => mapa.resize(), 50); // o mapa estava escondido: recalcula o tamanho

  $("#faixa-aluguel").hidden = !estado.aluguelAtivo;

  buscarPerfil().then((p) => { $("#saudacao").textContent = p.nome ? `Olá, ${p.nome.split(" ")[0]}` : ""; }).catch(() => {});

  const cache = estacoesDoCache();
  if (cache.length) desenharEstacoes(cache);
  try {
    desenharEstacoes(await buscarEstacoes());
  } catch (erro) {
    if (!cache.length) avisar(traduzirErro(erro), "erro");
  }
}

export async function telaEstacao(id) {
  const lista = $("#lista-bikes");
  lista.replaceChildren(criar("li", { classe: "texto-secundario", texto: "Carregando..." }));
  const idNum = Number.parseInt(id, 10);
  if (!Number.isInteger(idNum)) return (location.hash = "mapa");

  try {
    const [{ data: estacao, error: e1 }, { data: bikes, error: e2 }] = await Promise.all([
      db.from("estacoes_status").select("*").eq("id", idNum).maybeSingle(),
      db.from("bikes").select("codigo, tipo, bateria").eq("estacao_id", idNum).eq("status", "livre").order("tipo").order("codigo"),
    ]);
    if (e1 || e2) throw e1 || e2;
    if (!estacao) { avisar("Estação não encontrada.", "erro"); return (location.hash = "mapa"); }

    $("#estacao-nome").textContent = estacao.nome;
    $("#estacao-endereco").textContent = estacao.endereco;
    $("#estacao-livres").textContent = estacao.bikes_livres;
    $("#estacao-vagas").textContent = estacao.vagas_livres;
    $("#aviso-aluguel-ativo").hidden = !estado.aluguelAtivo; // explica por que não dá para alugar

    lista.replaceChildren();
    if (!bikes.length) {
      lista.append(criar("li", { classe: "vazio", texto: "Nenhuma bike livre nesta estação agora." }));
      return;
    }
    for (const b of bikes) {
      const sub = `${moeda(PRECO_MINUTO[b.tipo])}/min${b.tipo === "eletrica" && b.bateria != null ? ` · bateria ${b.bateria}%` : ""}`;
      const botao = criar("a", { classe: "botao botao-destaque", texto: "Alugar", atributos: { href: `#confirmar/${encodeURIComponent(b.codigo)}` } });
      if (estado.aluguelAtivo) {
        // RN01: com aluguel ativo, o botão fica cinza e não pode ser usado
        botao.removeAttribute("href");
        botao.setAttribute("aria-disabled", "true");
        botao.className = "botao botao-bloqueado";
        botao.textContent = "Indisponível";
        botao.title = "Você já tem um aluguel em andamento";
      }
      lista.append(criar("li", { classe: "item-cartao" }, [
        criar("div", { classe: "info" }, [
          criar("span", { classe: "titulo" }, [
            document.createTextNode(`${b.codigo} `),
            criar("span", { classe: `etiqueta ${b.tipo}`, texto: nomeTipo(b.tipo) }),
          ]),
          criar("span", { classe: "sub", texto: sub }),
        ]),
        botao,
      ]));
    }
  } catch (erro) {
    lista.replaceChildren(criar("li", { classe: "erro", texto: traduzirErro(erro) }));
  }
}
