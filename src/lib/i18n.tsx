import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";

export type Lang = "en" | "hi";

/**
 * Interface text in English and Hindi. Reports from the checks themselves are in English for now;
 * the verdict, the advice and everything around them follow the chosen language.
 */
const STRINGS = {
  en: {
    "nav.tools": "Tools",
    "nav.simple": "Simple mode",
    "nav.alerts": "Scam alerts",
    "nav.login": "Log in",
    "nav.signup": "Sign up",
    "nav.dashboard": "Dashboard",
    "nav.language": "हिंदी",
    "hero.title": "Check a link, a message, a news story or a review",
    "hero.highlight": "before you trust it.",
    "hero.body": "Trustek Shield runs plain, explainable checks on the things people get fooled by online. Each check shows what it found and where, so you can make the call yourself.",
    "hero.simple": "Check something now",
    "hero.account": "Create an account",
    "hero.dashboard": "Open dashboard",
    "hero.beta": "Early version: all checks are in beta.",
    "simple.title": "Is this a scam?",
    "simple.body": "Paste a link, a message, a phone number or a UPI ID.",
    "simple.placeholder": "Paste it here…",
    "simple.check": "Check",
    "simple.checking": "Checking…",
    "simple.again": "Check something else",
    "simple.family": "Send this to family on WhatsApp",
    "simple.details": "See the full report",
    "verdict.dangerous": "Dangerous",
    "verdict.suspicious": "Suspicious",
    "verdict.no_red_flags": "No red flags found",
    "verdict.incomplete": "Couldn't fully check",
    "advice.dangerous": "Very likely a scam. Don't click, reply, call back or pay.",
    "advice.suspicious": "Has warning signs. Don't share OTPs, PINs or card details.",
    "advice.no_red_flags": "We found no signs of a scam. Still, never share an OTP or PIN with anyone.",
    "advice.incomplete": "We couldn't check everything. Be careful and try again later.",
    "help.title": "Lost money or shared details?",
    "help.body": "Call 1930 (National Cyber Crime Helpline) at once. Fast reporting helps banks freeze the money.",
    "help.report": "Report at cybercrime.gov.in",
    "help.chakshu": "Report scam calls or SMS on Sanchar Saathi (Chakshu)",
    "share.title": "Share this result",
    "share.link": "Copy link",
    "share.copied": "Link copied",
    "share.whatsapp": "Share on WhatsApp",
    "share.making": "Making a link…",
    "footer.about": "About",
    "footer.how": "How we check",
    "footer.accuracy": "Accuracy",
    "footer.privacy": "Privacy",
    "footer.terms": "Terms",
    "footer.security": "Security",
    "footer.developers": "API and badge",
    "footer.business": "For businesses",
    "footer.appeal": "Site flagged wrongly?",
    "footer.reportNumber": "Report a scam number",
    "footer.helpline": "Cyber fraud helpline: 1930",
    "dash.hi": "Hi",
    "dash.pick": "Pick a check to run.",
    "dash.history": "Your recent checks",
    "dash.historyEmpty": "Checks you run appear here. They stay on this device.",
    "dash.clear": "Clear",
    "dash.watch": "Sites you're watching",
    "dash.watchEmpty": "Use \"Watch this site\" on a Website check report to get told if a site turns bad.",
    "dash.changed": "Got worse since you last looked",
  },
  hi: {
    "nav.tools": "टूल",
    "nav.simple": "आसान मोड",
    "nav.alerts": "स्कैम अलर्ट",
    "nav.login": "लॉग इन",
    "nav.signup": "साइन अप",
    "nav.dashboard": "डैशबोर्ड",
    "nav.language": "English",
    "hero.title": "किसी लिंक, मैसेज, खबर या रिव्यू पर भरोसा करने से पहले",
    "hero.highlight": "उसे जाँच लें।",
    "hero.body": "Trustek Shield उन चीज़ों की सरल जाँच करता है जिनसे लोग ऑनलाइन धोखा खाते हैं। हर जाँच बताती है कि क्या मिला और कहाँ से, ताकि फ़ैसला आप खुद ले सकें।",
    "hero.simple": "अभी जाँचें",
    "hero.account": "खाता बनाएं",
    "hero.dashboard": "डैशबोर्ड खोलें",
    "hero.beta": "शुरुआती संस्करण: सभी जाँचें बीटा में हैं।",
    "simple.title": "क्या यह धोखा है?",
    "simple.body": "कोई लिंक, मैसेज, फ़ोन नंबर या UPI ID यहाँ डालें।",
    "simple.placeholder": "यहाँ पेस्ट करें…",
    "simple.check": "जाँचें",
    "simple.checking": "जाँच हो रही है…",
    "simple.again": "कुछ और जाँचें",
    "simple.family": "परिवार को WhatsApp पर भेजें",
    "simple.details": "पूरी रिपोर्ट देखें",
    "verdict.dangerous": "ख़तरनाक",
    "verdict.suspicious": "संदिग्ध",
    "verdict.no_red_flags": "कोई ख़तरे का संकेत नहीं मिला",
    "verdict.incomplete": "पूरी जाँच नहीं हो सकी",
    "advice.dangerous": "यह लगभग निश्चित रूप से धोखा है। क्लिक न करें, जवाब न दें, वापस कॉल न करें, पैसे न भेजें।",
    "advice.suspicious": "इसमें धोखे के संकेत हैं। OTP, PIN या कार्ड की जानकारी किसी को न दें।",
    "advice.no_red_flags": "हमें धोखे के संकेत नहीं मिले। फिर भी, अपना OTP या PIN कभी किसी को न बताएं।",
    "advice.incomplete": "हम सब कुछ नहीं जाँच सके। सावधान रहें और बाद में फिर कोशिश करें।",
    "help.title": "पैसे गए या जानकारी दे दी?",
    "help.body": "तुरंत 1930 (राष्ट्रीय साइबर अपराध हेल्पलाइन) पर कॉल करें। जल्दी शिकायत करने से बैंक पैसे रोक सकते हैं।",
    "help.report": "cybercrime.gov.in पर शिकायत करें",
    "help.chakshu": "धोखे वाली कॉल या SMS की शिकायत संचार साथी (चक्षु) पर करें",
    "share.title": "यह नतीजा शेयर करें",
    "share.link": "लिंक कॉपी करें",
    "share.copied": "लिंक कॉपी हो गया",
    "share.whatsapp": "WhatsApp पर शेयर करें",
    "share.making": "लिंक बन रहा है…",
    "footer.about": "हमारे बारे में",
    "footer.how": "हम कैसे जाँचते हैं",
    "footer.accuracy": "सटीकता",
    "footer.privacy": "गोपनीयता",
    "footer.terms": "शर्तें",
    "footer.security": "सुरक्षा",
    "footer.developers": "API और बैज",
    "footer.business": "व्यवसायों के लिए",
    "footer.appeal": "साइट ग़लत चिह्नित हुई?",
    "footer.reportNumber": "धोखेबाज़ नंबर की शिकायत",
    "footer.helpline": "साइबर धोखाधड़ी हेल्पलाइन: 1930",
    "dash.hi": "नमस्ते",
    "dash.pick": "कोई जाँच चुनें।",
    "dash.history": "आपकी हाल की जाँचें",
    "dash.historyEmpty": "आपकी जाँचें यहाँ दिखेंगी। ये इसी डिवाइस पर रहती हैं।",
    "dash.clear": "मिटाएं",
    "dash.watch": "जिन साइटों पर नज़र है",
    "dash.watchEmpty": "किसी Website check रिपोर्ट पर \"इस साइट पर नज़र रखें\" दबाएं, साइट ख़राब होने पर आपको पता चलेगा।",
    "dash.changed": "पिछली बार से ज़्यादा ख़तरनाक",
  },
} as const;

export type StringKey = keyof (typeof STRINGS)["en"];
const KEY = "trustek_lang";

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: StringKey) => string;
}

const LanguageContext = createContext<LanguageContextValue>({ lang: "en", setLang: () => undefined, t: (key) => STRINGS.en[key] });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    return saved === "hi" || saved === "en" ? saved : "en";
  });
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(KEY, next);
    setLangState(next);
  }, []);
  const t = useCallback((key: StringKey) => STRINGS[lang][key] ?? STRINGS.en[key], [lang]);
  return <LanguageContext.Provider value={{ lang, setLang, t }}>{children}</LanguageContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLanguage = () => useContext(LanguageContext);

export function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  return (
    <button
      type="button"
      onClick={() => setLang(lang === "en" ? "hi" : "en")}
      className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={lang === "en" ? "हिंदी में देखें" : "View in English"}
    >
      {t("nav.language")}
    </button>
  );
}
