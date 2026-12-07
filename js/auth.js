// =========================================================
// Cadastro, login, perfil e logout (RF01, RF02, RF10)
// O login é feito pelo Supabase Auth: a senha nunca fica
// guardada no app nem no nosso banco em texto puro.
// =========================================================
import { db } from "./supabase.js";
import { $, avisar, traduzirErro, carregando } from "./util.js";
import { estado, irPara } from "./app.js";
import { telaAdmin } from "./admin.js";

const emailValido = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
const somenteDigitos = (texto) => texto.replace(/\D/g, "");

export function iniciarAuth() {
  // ---------- Cadastro ----------
  $("#form-cadastro").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const erro = $(".erro", form);
    const botao = $("button[type=submit]", form);
    const nome = form.nome.value.trim();
    const email = form.email.value.trim().toLowerCase();
    const telefone = form.telefone.value.trim();
    const senha = form.senha.value;

    erro.textContent = "";
    if (nome.length < 3) return (erro.textContent = "Digite seu nome completo.");
    if (!emailValido(email)) return (erro.textContent = "Digite um e-mail válido.");
    if (somenteDigitos(telefone).length < 10) return (erro.textContent = "Digite um telefone com DDD.");
    if (senha.length < 8) return (erro.textContent = "A senha precisa ter pelo menos 8 caracteres.");

    carregando(botao, true, "Criando conta...");
    const { data, error } = await db.auth.signUp({
      email,
      password: senha,
      options: {
        data: { nome, telefone }, // vira o perfil automaticamente (gatilho no banco)
        emailRedirectTo: location.origin,
      },
    });
    carregando(botao, false);

    if (error) return (erro.textContent = traduzirErro(error));
    form.reset();
    if (!data.session) {
      // Projeto com confirmação de e-mail ligada
      avisar("Conta criada! Confirme pelo link enviado ao seu e-mail.");
      irPara("login");
    } else {
      avisar(`Bem-vindo(a), ${nome.split(" ")[0]}!`);
    }
  });

  // ---------- Login ----------
  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const erro = $(".erro", form);
    const botao = $("button[type=submit]", form);
    const email = form.email.value.trim().toLowerCase();
    const senha = form.senha.value;

    erro.textContent = "";
    if (!emailValido(email) || !senha) return (erro.textContent = "Preencha e-mail e senha.");

    carregando(botao, true, "Entrando...");
    const { error } = await db.auth.signInWithPassword({ email, password: senha });
    carregando(botao, false);
    if (error) return (erro.textContent = traduzirErro(error));
    form.reset();
  });

  // ---------- Perfil: salvar ----------
  $("#form-perfil").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const erro = $(".erro", form);
    const botao = $("button[type=submit]", form);
    const nome = form.nome.value.trim();
    const telefone = form.telefone.value.trim();

    erro.textContent = "";
    if (nome.length < 3) return (erro.textContent = "Digite seu nome completo.");
    if (somenteDigitos(telefone).length < 10) return (erro.textContent = "Digite um telefone com DDD.");

    carregando(botao, true, "Salvando...");
    const { error } = await db.from("perfis").update({ nome, telefone }).eq("id", estado.sessao.user.id);
    carregando(botao, false);
    if (error) return (erro.textContent = traduzirErro(error));
    avisar("Perfil atualizado.");
  });

  // ---------- Sair ----------
  $("#botao-sair").addEventListener("click", async () => {
    await db.auth.signOut();
    avisar("Você saiu da conta.");
  });
}

// Busca o perfil do usuário logado (usado no Perfil e na saudação do mapa)
export async function buscarPerfil() {
  const { data, error } = await db.from("perfis").select("nome, telefone, admin").eq("id", estado.sessao.user.id).maybeSingle();
  if (error) throw error;
  return data || { nome: "", telefone: "", admin: false };
}

export async function telaPerfil() {
  const form = $("#form-perfil");
  $(".erro", form).textContent = "";
  form.email.value = estado.sessao.user.email;
  try {
    const perfil = await buscarPerfil();
    form.nome.value = perfil.nome;
    form.telefone.value = perfil.telefone;
    // Seção Administração só para admin (o banco também confere em cada ação)
    await telaAdmin(perfil.admin === true);
  } catch (erro) {
    $(".erro", form).textContent = traduzirErro(erro);
    await telaAdmin(false);
  }
}
