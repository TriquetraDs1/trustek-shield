/** The made-up messages behind "Check this example" and the README's live link. People trying them aren't reporting scams. */
export const DEMO_MESSAGES = [
  "Dear customer, your bank KYC has expired. Your account will be blocked today. Update your PAN now at yourbank-kyc.example or call and share the OTP to continue.",
  "प्रिय ग्राहक, आपका बैंक KYC समाप्त हो गया है। आपका खाता आज बंद हो जाएगा। अभी अपना PAN अपडेट करें: yourbank-kyc.example या कॉल करके OTP बताएं।",
  "Dear consumer, your electricity will be disconnected tonight at 9.30 pm because your last month bill was not updated. Call our electricity officer immediately on 98XXXXXX10 and pay Rs 10 to update your bill. Thank you.",
];

export const isDemoMessage = (text: string) => DEMO_MESSAGES.includes(text.trim());
