/** The made-up messages behind the examples on the home page and the README's live link. People trying them aren't reporting scams. */
export const DEMO_MESSAGES = [
  "Dear customer, your bank KYC has expired. Your account will be blocked today. Update your PAN now at yourbank-kyc.example or call and share the OTP to continue.",
  "प्रिय ग्राहक, आपका बैंक KYC समाप्त हो गया है। आपका खाता आज बंद हो जाएगा। अभी अपना PAN अपडेट करें: yourbank-kyc.example या कॉल करके OTP बताएं।",
  "Dear consumer, your electricity will be disconnected tonight at 9.30 pm because your last month bill was not updated. Call our electricity officer immediately on 98XXXXXX10 and pay Rs 10 to update your bill. Thank you.",
  "India Post: your parcel is on hold because of a wrong address. Pay Rs 25 redelivery fee within 24 hours at indiapost-parcel.example",
  "Earn Rs 3000 to 8000 daily from home. Just like YouTube videos. No experience needed. Message HR on WhatsApp now.",
  "प्रिय उपभोक्ता, पिछले महीने का बिल अपडेट न होने के कारण आज रात 9:30 बजे आपकी बिजली काट दी जाएगी। तुरंत बिजली अधिकारी को 98XXXXXX10 पर कॉल करें।",
  "इंडिया पोस्ट: ग़लत पते के कारण आपका पार्सल रुका है। 24 घंटे में 25 रुपये का शुल्क यहाँ भरें: indiapost-parcel.example",
  "घर बैठे रोज़ 3000 से 8000 रुपये कमाएं। सिर्फ़ YouTube वीडियो लाइक करें। अभी WhatsApp पर HR को मैसेज करें।",
];

export const isDemoMessage = (text: string) => DEMO_MESSAGES.includes(text.trim());
