import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";

export type Lang = "en" | "hi";

/**
 * Interface text in English and Hindi. The checks write their reports in English, and
 * lib/report/hindi turns those into Hindi when they are shown.
 */
const STRINGS = {
  en: {
    "nav.alerts": "Alerts",
    "nav.language": "हिंदी",
    "simple.title": "Is this a scam?",
    "simple.body": "Paste a link, a message, a phone number or a UPI ID.",
    "simple.placeholder": "Paste it here…",
    "simple.check": "Check",
    "simple.checking": "Checking…",
    "simple.again": "Check something else",
    "simple.family": "Send this to family on WhatsApp",
    "simple.details": "See the full report",
    "load.title": "This page didn't load",
    "load.body": "Trustek may have just been updated, or your connection dropped.",
    "load.kept": "What you pasted is still here.",
    "load.retry": "Try again",
    "verdict.dangerous": "Likely dangerous",
    "verdict.suspicious": "Suspicious",
    "verdict.no_red_flags": "No red flags found",
    "verdict.incomplete": "Couldn't fully check",
    "advice.dangerous": "Very likely a scam. Don't click, reply, call back or pay.",
    "advice.suspicious": "Has warning signs. Don't share OTPs, PINs or card details.",
    "advice.no_red_flags": "New scams often pass every check. If someone is rushing you, stop and call the company on a number you already know. Never share an OTP or PIN.",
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
    "footer.appeal": "Site flagged wrongly?",
    "footer.reportNumber": "Report a scam number",
    "footer.helpline": "National Cyber Crime Helpline. Call as soon as you can, so the bank can try to stop the payment.",
    "dash.title": "What do you want to check?",
    "dash.history": "Your recent checks",
    "dash.historyEmpty": "Checks you run appear here. They stay on this device.",
    "dash.clear": "Clear",
    "dash.watch": "Sites you're watching",
    "dash.watchEmpty": "Use \"Watch this site\" on a Website check report to get told if a site turns bad.",
    "dash.changed": "Got worse since you last looked",
    "aside.others": "Other checks",
    "nav.checks": "Checks",
    "nav.message": "Messages",
    "nav.website": "Websites",
    "nav.news": "News",
    "nav.reviews": "Reviews",
    "theme.dark": "Use dark colours",
    "theme.light": "Use light colours",
    "home.title": "Paste any suspicious link or message. Know in seconds if it's a scam.",
    "home.body": "Built for India: fake KYC texts, UPI refund tricks, job offers, electricity threats and courier scams. Free, with no account.",
    "home.label": "Link, message, phone number or UPI ID",
    "home.private": "We don't keep what you paste. If we find nothing, that isn't proof it's safe.",
    "home.exampleTitle": "How to spot a fake bank message",
    "home.exampleTry": "Check this example",
    "home.try": "Nothing to paste? Try one of these made-up scam texts.",
    "home.scamNext": "What happens next",
    "home.scamDo": "What to do",
    "home.checkNow": "Check a link or message",
    "home.tools": "Check something in more detail",
    "home.extras": "Also on Trustek",
    "home.demo": "Watch it catch a scam text",
    "home.demoNote": "60 seconds, no sound. We made up the message, copying a common electricity bill scam.",
    "home.totals": "Trustek knows {scams} scam addresses. It has scanned {checked} links and counts {trusted} sites as trustworthy.",
    "home.totalsNote": "A program adds to these every few hours. We call a site trustworthy when its owner is checked, like a bank or government office, or people in India have used it for over a year, and our last scans found nothing wrong. A trustworthy site can still be hacked, so check the link you were sent.",
    "home.totalsUpdated": "Last updated",
    "home.scams": "Common scams in India",
    "home.scamsMore": "All the scams going around in India now",
    "home.limitsTitle": "What Trustek can't tell you",
    "verdict.caveat": "This is not a guarantee that it's safe.",
    "verdict.notGuarantee": "not a guarantee",
    "footer.lost": "Lost money to a scam?",
    "footer.groupAbout": "Trustek",
    "footer.groupReport": "Report and use",
    "footer.groupLegal": "Policies",
    "footer.saved": "Your recent checks",
  },
  hi: {
    "nav.alerts": "अलर्ट",
    "nav.language": "English",
    "simple.title": "क्या यह धोखा है?",
    "simple.body": "कोई लिंक, मैसेज, फ़ोन नंबर या UPI ID यहाँ डालें।",
    "simple.placeholder": "यहाँ पेस्ट करें…",
    "simple.check": "जाँचें",
    "simple.checking": "जाँच हो रही है…",
    "simple.again": "कुछ और जाँचें",
    "simple.family": "परिवार को WhatsApp पर भेजें",
    "simple.details": "पूरी रिपोर्ट देखें",
    "load.title": "यह पेज नहीं खुला",
    "load.body": "हो सकता है Trustek अभी अपडेट हुआ हो, या आपका इंटरनेट कट गया हो।",
    "load.kept": "आपने जो पेस्ट किया था, वह यहीं है।",
    "load.retry": "फिर से कोशिश करें",
    "verdict.dangerous": "संभवतः ख़तरनाक",
    "verdict.suspicious": "संदिग्ध",
    "verdict.no_red_flags": "कोई ख़तरे का संकेत नहीं मिला",
    "verdict.incomplete": "पूरी जाँच नहीं हो सकी",
    "advice.dangerous": "यह लगभग निश्चित रूप से धोखा है। क्लिक न करें, जवाब न दें, वापस कॉल न करें, पैसे न भेजें।",
    "advice.suspicious": "इसमें धोखे के संकेत हैं। OTP, PIN या कार्ड की जानकारी किसी को न दें।",
    "advice.no_red_flags": "नए धोखे अक्सर हर जाँच से बच निकलते हैं। कोई जल्दी करने को कहे तो रुकें और कंपनी को उस नंबर पर कॉल करें जो आप पहले से जानते हैं। OTP या PIN किसी को न दें।",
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
    "footer.appeal": "साइट ग़लत चिह्नित हुई?",
    "footer.reportNumber": "धोखेबाज़ नंबर की शिकायत",
    "footer.helpline": "राष्ट्रीय साइबर अपराध हेल्पलाइन। जल्द से जल्द कॉल करें, ताकि बैंक भुगतान रोकने की कोशिश कर सके।",
    "dash.title": "आप क्या जाँचना चाहते हैं?",
    "dash.history": "आपकी हाल की जाँचें",
    "dash.historyEmpty": "आपकी जाँचें यहाँ दिखेंगी। ये इसी डिवाइस पर रहती हैं।",
    "dash.clear": "मिटाएं",
    "dash.watch": "जिन साइटों पर नज़र है",
    "dash.watchEmpty": "किसी Website check रिपोर्ट पर \"इस साइट पर नज़र रखें\" दबाएं, साइट ख़राब होने पर आपको पता चलेगा।",
    "dash.changed": "पिछली बार से ज़्यादा ख़तरनाक",
    "aside.others": "दूसरी जाँचें",
    "nav.checks": "जाँचें",
    "nav.message": "मैसेज",
    "nav.website": "वेबसाइट",
    "nav.news": "खबरें",
    "nav.reviews": "रिव्यू",
    "theme.dark": "गहरे रंग में देखें",
    "theme.light": "हल्के रंग में देखें",
    "home.title": "शक वाला लिंक या मैसेज पेस्ट करें। कुछ सेकंड में जानें कि धोखा है या नहीं।",
    "home.body": "भारत के लिए बना: नकली KYC मैसेज, UPI रिफ़ंड के झाँसे, नौकरी के ऑफ़र, बिजली कटने की धमकी और कूरियर के धोखे। मुफ़्त, बिना खाते के।",
    "home.label": "लिंक, मैसेज, फ़ोन नंबर या UPI ID",
    "home.private": "आपका मैसेज हम अपने पास नहीं रखते। कुछ न मिले तो भी यह सुरक्षित होने का सबूत नहीं।",
    "home.exampleTitle": "बैंक का नकली मैसेज कैसे पहचानें",
    "home.exampleTry": "यह उदाहरण जाँचें",
    "home.try": "पेस्ट करने को कुछ नहीं? हमारे बनाए इन नकली मैसेज में से एक जाँचकर देखें।",
    "home.scamNext": "आगे क्या होता है",
    "home.scamDo": "क्या करें",
    "home.checkNow": "लिंक या मैसेज जाँचें",
    "home.tools": "ज़्यादा विस्तार से जाँचें",
    "home.extras": "Trustek पर यह भी",
    "home.demo": "देखें, धोखे वाला मैसेज कैसे पकड़ा जाता है",
    "home.demoNote": "60 सेकंड, बिना आवाज़, अंग्रेज़ी में। यह मैसेज हमने बिजली बिल के एक आम धोखे जैसा बनाया है।",
    "home.totals": "Trustek धोखे वाले {scams} पते जानता है। इसने {checked} लिंक जाँचे हैं और {trusted} साइटों को भरोसेमंद मानता है।",
    "home.totalsNote": "एक प्रोग्राम हर कुछ घंटों में इन्हें बढ़ाता है। हम किसी साइट को भरोसेमंद तब कहते हैं जब उसका मालिक जाँचा हुआ हो, जैसे बैंक या सरकारी दफ़्तर, या भारत में लोग उसे एक साल से ज़्यादा से इस्तेमाल कर रहे हों, और हमारी पिछली जाँचों में कुछ ग़लत न मिला हो। भरोसेमंद साइट भी हैक हो सकती है, इसलिए आपको भेजा गया लिंक ज़रूर जाँचें।",
    "home.totalsUpdated": "पिछला अपडेट",
    "home.scams": "भारत में आम धोखे",
    "home.scamsMore": "भारत में अभी चल रहे सभी धोखे",
    "home.limitsTitle": "Trustek क्या नहीं बता सकता",
    "verdict.caveat": "इसका मतलब यह नहीं कि यह सुरक्षित है।",
    "verdict.notGuarantee": "सुरक्षित होने की गारंटी नहीं",
    "footer.lost": "धोखे में पैसे गए?",
    "footer.groupAbout": "Trustek",
    "footer.groupReport": "शिकायत और इस्तेमाल",
    "footer.groupLegal": "नीतियाँ",
    "footer.saved": "आपकी हाल की जाँचें",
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
      className="py-2 underline underline-offset-4 hover:no-underline"
      lang={lang === "en" ? "hi" : "en"}
      aria-label={lang === "en" ? "हिंदी में देखें" : "View in English"}
    >
      {t("nav.language")}
    </button>
  );
}
