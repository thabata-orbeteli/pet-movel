/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Nome da empresa antes do login (tela Entrar); padrão "Studio Pet Móvel". */
  readonly VITE_NOME_EMPRESA?: string
  /** Domínio dos e-mails internos de login; padrão "acesso.studiopetmovel.com.br". */
  readonly VITE_DOMINIO_LOGIN?: string
}
