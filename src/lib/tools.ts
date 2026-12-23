export interface Tool {
  slug: string;
  title: string;
  /** What it does, in one or two sentences. */
  description: string;
  titleHi: string;
  descriptionHi: string;
  /** Not part of the main promise (links and messages), so it is listed after it. */
  extra?: boolean;
}

export const tools: Tool[] = [
  {
    slug: "message-check",
    title: "Message check",
    description: "For an SMS, a WhatsApp forward, an email, a phone number or a UPI ID. Looks for known scam wording and checks every link and number inside.",
    titleHi: "मैसेज की जाँच",
    descriptionHi: "SMS, WhatsApp मैसेज, ईमेल, फ़ोन नंबर या UPI ID के लिए। धोखे वाली भाषा और अंदर के हर लिंक और नंबर को जाँचता है।",
  },
  {
    slug: "website-scanner",
    title: "Website check",
    description: "For a link, before you log in or pay. Looks at how old the site is, whether it copies a known brand, and whether it's on a list of scam sites.",
    titleHi: "वेबसाइट की जाँच",
    descriptionHi: "लॉगिन या भुगतान से पहले किसी लिंक के लिए। देखता है कि साइट कितनी पुरानी है, किसी जाने-माने ब्रांड की नकल तो नहीं, और धोखे वाली साइटों की सूची में तो नहीं।",
  },
  {
    slug: "fake-news",
    extra: true,
    title: "News check",
    description: "For a story or a forward, before you share it. Finds what fact-checkers have said about it and who else is reporting it.",
    titleHi: "खबर की जाँच",
    descriptionHi: "किसी खबर या फ़ॉरवर्ड को शेयर करने से पहले। बताता है कि फ़ैक्ट-चेकर्स ने क्या कहा और यह खबर और कहाँ छपी है।",
  },
  {
    slug: "review-analyzer",
    extra: true,
    title: "Review check",
    description: "For a batch of product reviews, before you buy. Points out copied and paid reviews, and works out the rating without them.",
    titleHi: "रिव्यू की जाँच",
    descriptionHi: "ख़रीदने से पहले प्रोडक्ट के रिव्यू के लिए। कॉपी किए हुए और पैसे देकर लिखवाए रिव्यू बताता है, और उनके बिना रेटिंग निकालता है।",
  },
];

export const getTool = (slug: string | undefined) => tools.find((tool) => tool.slug === slug);
