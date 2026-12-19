/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL that receives feedback form submissions as a JSON POST (e.g. a Formspree endpoint). */
  readonly VITE_FEEDBACK_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
