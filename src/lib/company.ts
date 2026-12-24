/**
 * Business details shown on the About page and in the footer. Set them as GitHub variables
 * (see DEPLOY.md, "Business details"); anything left empty is simply not shown.
 */
const env = import.meta.env;

export const COMPANY = {
  name: "Trustek Shield",
  owner: env.VITE_OWNER_NAME ?? "",
  email: env.VITE_CONTACT_EMAIL ?? "",
  address: env.VITE_BUSINESS_ADDRESS ?? "",
  udyam: env.VITE_UDYAM_NUMBER ?? "",
  dpiit: env.VITE_DPIIT_NUMBER ?? "",
  grievanceOfficer: env.VITE_GRIEVANCE_OFFICER ?? env.VITE_OWNER_NAME ?? "",
  grievanceEmail: env.VITE_GRIEVANCE_EMAIL ?? env.VITE_CONTACT_EMAIL ?? "",
  telegramBot: (env.VITE_TELEGRAM_BOT ?? "").replace(/^@/, ""),
  whatsappNumber: (env.VITE_WHATSAPP_NUMBER ?? "").replace(/\D/g, ""),
  statusPage: env.VITE_STATUS_PAGE_URL ?? "",
};

/** The site's own address, for messages about Trustek itself. */
export const SITE_HOST = "trustek-shield.pages.dev";

/** Official places to report scams in India. */
export const HELPLINES = {
  phone: "1930",
  cybercrime: "https://cybercrime.gov.in",
  chakshu: "https://sancharsaathi.gov.in/sfc/",
  echallan: "https://echallan.parivahan.gov.in",
};
