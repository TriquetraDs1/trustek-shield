import type { Lang } from "@/lib/i18n";

/** A made-up scam message for the home page. Marked parts match the notes, in order. */
export const EXAMPLE: Record<Lang, { parts: Array<string | { mark: string }>; notes: string[] }> = {
  en: {
    parts: ["Dear customer, your bank KYC has expired. ", { mark: "Your account will be blocked today." }, " Update your PAN now at ", { mark: "yourbank-kyc.example" }, " or call and ", { mark: "share the OTP" }, " to continue."],
    notes: ["It rushes you. Banks don't block an account the same day by SMS.", "The link isn't the bank's own address. Open the bank's app instead.", "It asks for an OTP. Nobody from a bank will ever need yours."],
  },
  hi: {
    parts: ["प्रिय ग्राहक, आपका बैंक KYC समाप्त हो गया है। ", { mark: "आपका खाता आज बंद हो जाएगा।" }, " अभी अपना PAN अपडेट करें: ", { mark: "yourbank-kyc.example" }, " या कॉल करके ", { mark: "OTP बताएं" }, "।"],
    notes: ["यह जल्दबाज़ी करवाता है। बैंक SMS भेजकर उसी दिन खाता बंद नहीं करते।", "यह लिंक बैंक का असली पता नहीं है। बैंक का ऐप खोलें।", "यह OTP माँगता है। बैंक का कोई भी व्यक्ति आपसे OTP नहीं माँगेगा।"],
  },
};

export const exampleText = (lang: Lang) => EXAMPLE[lang].parts.map((p) => (typeof p === "string" ? p : p.mark)).join("");
