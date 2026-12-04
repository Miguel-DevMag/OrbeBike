// =========================================================
// Funções de apoio usadas em várias telas
// =========================================================

// Regras de preço (iguais às do banco — o valor final é sempre calculado no banco)
export const PRECO_MINUTO = { comum: 0.25, eletrica: 0.5 };
export const VALOR_MINIMO = 2.0;

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

// Cria um elemento com texto seguro (sem innerHTML com dados do banco,
// o que evita ataques de XSS).
export function criar(tag, { classe, texto, atributos } = {}, filhos = []) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined && texto !== null) el.textContent = String(texto);
  if (atributos) for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  for (const f of filhos) if (f) el.append(f);
  return el;
}

export function moeda(valor) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function duracao(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${ss}`;
}

export function dataHora(iso) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Mesma fórmula do banco: valor = máximo(2,00 ; minutos × preço por minuto)
export function calcularValor(minutos, tipo) {
  return Math.max(VALOR_MINIMO, minutos * (PRECO_MINUTO[tipo] ?? PRECO_MINUTO.comum));
}

export function minutosDesde(inicioIso) {
  return Math.max(1, Math.ceil((Date.now() - new Date(inicioIso).getTime()) / 60000));
}

export const nomeTipo = (tipo) => (tipo === "eletrica" ? "Elétrica" : "Comum");
export const nomePagamento = (forma) => (forma === "pix" ? "Pix" : "Cartão de crédito");

// Mensagem rápida na parte de baixo da tela
let temporizadorToast;
export function avisar(mensagem, tipo = "ok") {
  const toast = $("#toast");
  toast.textContent = mensagem;
  toast.classList.toggle("erro-toast", tipo === "erro");
  toast.classList.add("visivel");
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => toast.classList.remove("visivel"), 3500);
}

// Traduz as mensagens de erro mais comuns do Supabase
export function traduzirErro(erro) {
  const msg = erro?.message || String(erro || "");
  if (!navigator.onLine) return "Sem internet. Conecte-se e tente de novo.";
  if (/Invalid login credentials/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/already registered|already been registered/i.test(msg)) return "Este e-mail já está cadastrado.";
  if (/Email not confirmed/i.test(msg)) return "Confirme seu e-mail antes de entrar (veja sua caixa de entrada).";
  if (/Password should be|weak password/i.test(msg)) return "Senha fraca. Use pelo menos 8 caracteres, com letras e números.";
  if (/rate limit|too many/i.test(msg)) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (/invalid.*email|Unable to validate email/i.test(msg)) return "E-mail inválido.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Não foi possível conectar. Verifique sua internet.";
  return msg || "Algo deu errado. Tente novamente.";
}

// Liga/desliga o estado "carregando" de um botão
export function carregando(botao, ativo, textoCarregando = "Aguarde...") {
  if (!botao) return;
  if (ativo) {
    botao.dataset.textoOriginal = botao.textContent;
    botao.textContent = textoCarregando;
    botao.classList.add("carregando");
    botao.disabled = true;
  } else {
    botao.textContent = botao.dataset.textoOriginal || botao.textContent;
    botao.classList.remove("carregando");
    botao.disabled = false;
  }
}
