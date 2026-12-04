// =========================================================
// Conexão com o Supabase (banco de dados + login)
// A chave abaixo é a chave PÚBLICA (publishable). Ela pode
// ficar no navegador: a segurança dos dados é garantida pelas
// regras RLS e pelas funções no banco, não por esconder a chave.
// NUNCA coloque aqui a chave secreta (service_role / secret).
// =========================================================

const SUPABASE_URL = "https://yxffqjkehfiuimedkidl.supabase.co";
const SUPABASE_CHAVE_PUBLICA = "sb_publishable_Frmq4MbcJb4MYqURLMqIhg_FJfqLjkh";

// window.supabase vem do arquivo /vendor/supabase.js
export const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_CHAVE_PUBLICA, {
  auth: {
    persistSession: true,     // mantém o usuário logado ao fechar o app
    autoRefreshToken: true,
    detectSessionInUrl: true, // necessário para o link de confirmação de e-mail
  },
});
