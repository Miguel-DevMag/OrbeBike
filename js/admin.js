// =========================================================
// Administração: bikes em manutenção (somente admin)
// A seção só aparece no Perfil de quem é admin, mas a
// SEGURANÇA está no banco: as funções listar_manutencao e
// liberar_bike recusam qualquer usuário que não seja admin.
// =========================================================
import { db } from "./supabase.js";
import { $, criar, avisar, traduzirErro, carregando, dataHora, nomeTipo } from "./util.js";

// Mostra ou esconde a seção e, se for admin, carrega a lista
export async function telaAdmin(ehAdmin) {
  const painel = $("#painel-admin");
  painel.hidden = !ehAdmin;
  if (ehAdmin) await carregarManutencao();
}

async function carregarManutencao() {
  const lista = $("#lista-manutencao");
  const erro = $("#painel-admin .erro");
  erro.textContent = "";
  lista.replaceChildren(criar("li", { classe: "texto-secundario", texto: "Carregando..." }));

  const { data, error } = await db.rpc("listar_manutencao");
  lista.replaceChildren();
  if (error) { erro.textContent = traduzirErro(error); return; }
  if (!data.length) {
    lista.append(criar("li", { classe: "vazio", texto: "Nenhuma bike em manutenção." }));
    return;
  }

  for (const bike of data) {
    const problemas = criar("ul", { classe: "lista-problemas" });
    if (!bike.problemas.length) problemas.append(criar("li", { texto: "Sem problema descrito." }));
    for (const p of bike.problemas) {
      problemas.append(criar("li", { texto: `“${p.descricao}” · ${dataHora(p.criado_em)}` }));
    }

    const botao = criar("button", { classe: "botao botao-destaque", texto: "Liberar", atributos: { type: "button" } });
    botao.addEventListener("click", () => liberar(bike.codigo, botao));

    lista.append(criar("li", { classe: "item-cartao item-manutencao" }, [
      criar("div", { classe: "info" }, [
        criar("span", { classe: "titulo" }, [
          document.createTextNode(`${bike.codigo} `),
          criar("span", { classe: `etiqueta ${bike.tipo}`, texto: nomeTipo(bike.tipo) }),
        ]),
        criar("span", { classe: "sub", texto: bike.estacao ? `Em ${bike.estacao}` : "Sem estação" }),
        problemas,
      ]),
      botao,
    ]));
  }
}

async function liberar(codigo, botao) {
  const erro = $("#painel-admin .erro");
  erro.textContent = "";
  carregando(botao, true, "Liberando...");
  const { data, error } = await db.rpc("liberar_bike", { p_codigo: codigo });
  carregando(botao, false);
  if (error) { erro.textContent = traduzirErro(error); return; }
  const r = data?.[0];
  avisar(`Bike ${r?.codigo ?? codigo} liberada${r?.estacao ? ` em ${r.estacao}` : ""}.`);
  await carregarManutencao(); // atualiza a lista
}
