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

/** Made-up scam texts to try on the home page. Each must also be in DEMO_MESSAGES, so trying one doesn't add to the public scam counts. */
export const SAMPLES: Record<Lang, Array<{ name: string; text: string }>> = {
  en: [
    {
      name: "Power cut threat",
      text: "Dear consumer, your electricity will be disconnected tonight at 9.30 pm because your last month bill was not updated. Call our electricity officer immediately on 98XXXXXX10 and pay Rs 10 to update your bill. Thank you.",
    },
    { name: "Parcel on hold", text: "India Post: your parcel is on hold because of a wrong address. Pay Rs 25 redelivery fee within 24 hours at indiapost-parcel.example" },
    { name: "Part-time job", text: "Earn Rs 3000 to 8000 daily from home. Just like YouTube videos. No experience needed. Message HR on WhatsApp now." },
  ],
  hi: [
    { name: "बिजली कटने की धमकी", text: "प्रिय उपभोक्ता, पिछले महीने का बिल अपडेट न होने के कारण आज रात 9:30 बजे आपकी बिजली काट दी जाएगी। तुरंत बिजली अधिकारी को 98XXXXXX10 पर कॉल करें।" },
    { name: "पार्सल रुका है", text: "इंडिया पोस्ट: ग़लत पते के कारण आपका पार्सल रुका है। 24 घंटे में 25 रुपये का शुल्क यहाँ भरें: indiapost-parcel.example" },
    { name: "घर बैठे नौकरी", text: "घर बैठे रोज़ 3000 से 8000 रुपये कमाएं। सिर्फ़ YouTube वीडियो लाइक करें। अभी WhatsApp पर HR को मैसेज करें।" },
  ],
};
