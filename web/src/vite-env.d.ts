/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Nome da empresa antes do login (tela Entrar); padrão "Studio Pet Móvel". */
  readonly VITE_NOME_EMPRESA?: string
  /** Domínio dos e-mails internos de login; padrão "acesso.studiopetmovel.com.br". */
  readonly VITE_DOMINIO_LOGIN?: string
  /** Nome do responsável antes de ler o banco (ex.: fatura pública); padrão "Carlos". Depois do login vem da tabela empresa. */
  readonly VITE_NOME_RESPONSAVEL?: string
  /** Endereço só de cobrança (links das faturas), ex.: "https://cobranca.studiopetmovel.com.br"; vazio = o do app. */
  readonly VITE_DOMINIO_COBRANCA?: string
}
