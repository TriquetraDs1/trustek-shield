import type { MessageFacts } from "./facts.ts";

/**
 * How the scams people in India get most actually work, one rule each.
 * Each rule needs the story (what the message is about and the problem it invents) and the ask (what it
 * wants from you). Story plus ask is a scam. A story without an ask is at most a warning, because genuine
 * banks, power companies and couriers tell people about the same problems.
 *
 * `reasons` finish the sentence "It ...", and are shown to the reader as they are.
 */
export interface RuleMatch {
  strength: "strong" | "weak";
  reasons: string[];
}

export type Rule = (f: MessageFacts) => RuleMatch | null;

const has = (f: MessageFacts, ...patterns: RegExp[]) => patterns.some((p) => p.test(f.words));
const found = (...items: Array<string | false | null | undefined>) => items.filter((i): i is string => Boolean(i));

/** The ways a scam message gets the reader to act that a genuine company doesn't use. */
function asks(f: MessageFacts): string[] {
  return found(
    f.asksSecret && "asks for an OTP, PIN or card number",
    f.apk && "wants you to install an app file",
    f.remoteApp && "wants you to install an app that lets a stranger control your phone",
    f.callForwarding && "asks you to dial a code that forwards your calls and OTPs to someone else",
    f.unknownLinks.length > 0 && "sends you to a link that isn't a known official site",
    f.upiId && "asks you to pay a UPI ID",
    f.mobile && has(f, /\b(call|contact|contect|speak|talk|sampark|baat|phone|whatsapp|msg|message|update)\b/, /(कॉल|संपर्क|बात|फोन|व्हाट्सएप)/) && "gives a personal mobile number to call",
  );
}

/** A small "verification" payment, whose only purpose is to capture card or UPI details. */
const TOKEN_FEE = /(\brs\.?|₹|\binr) ?\d{1,2}\b(?![,.\d])|\b\d{1,2} ?(rs|rupees?|rupa?y\w*)\b|\b\d{1,2} (रुपये|रुपए)/;
/** Pushes the reader to phone someone. News reports and warnings often leave the number itself out. */
const CALL_NOW = /\b(call|contact)\b.{0,25}\b(immediately|now|officer|this number|at once)\b|\bimmediately (call|contact)\b/;
const FEE = /\b(fees?|charges?|deposit|security|advance)\b|(शुल्क|फीस|चार्ज|जमा कर)/;

/** "No registration fee", "zero processing fee", "koi charge nahi": the opposite of asking for one. */
const NO_FEE = /\b(no|zero|nil|without( any)?|free of|bina( kisi)?|koi( bhi)?) (?:[\w-]+ ){0,3}?(fees?|charges?|deposit|payment|investment)\b( (or|and|aur) ([\w-]+ ){0,2}(fees?|charges?))?( nahi\w*| nhi)?|\b(fees?|charges?) (nahi|nhi|waived|free)\b|(कोई|बिना).{0,20}(शुल्क|फीस|चार्ज)( नहीं)?/g;
const withoutNoFee = (f: MessageFacts): MessageFacts => ({ ...f, words: f.words.replace(NO_FEE, " ") });
/** WhatsApp, in the misspellings scammers use to get past filters: "vvhatsapp", "wasap", "what-sapp". */
const WHATSAPP = /\b(w|vv)h?ats?[- ]?t?s?app?t?\b|\bwh?atsa+p+t?\b|\bvvhat\w*|\bwasap\b|\b(on|add) (ws|wa|whats)\b|\bwa (job|me)\b/;

const kyc: Rule = (f) => {
  const account = has(
    f,
    /\b(kyc|pan|aadhaa?r|adhaa?r|account|a\/c|khata|khaata|(debit|credit|atm|bank|sim) ?card|atm|sim|net ?banking|wallet|fastag|yono|bank manager|bank|(jio|airtel|vi|bsnl) (number|team|sim))\b/,
    /(केवाईसी|पैन|आधार|खाता|खाते|एटीएम|कार्ड|सिम|बैंक)/,
  );
  if (has(f, /\b(voter ?id|aadhaa?r|pan card|ration card)\b/) && has(f, /\bscan\b.{0,15}\bqr\b/, /\b(download|install)\b.{0,45}\bapp\b/) && has(f, /\b(activate|update|verify)\b/) && !f.realLinks.length) {
    return { strength: "weak", reasons: ["wants you to scan a code or install an app to update an ID card"] };
  }
  if (!account || has(f, /\b(electricity|bijli|meter|gas (supply|connection)|parcel|courier)\b/, /(बिजली|मीटर|पार्सल|कूरियर)/)) return null;
  const threat = has(
    f,
    /\b(blocked|blocking|(be|is|get) block|suspend\w*|de-?activat\w*|clos(e|ed)|fr(ee|o)ze(n)?|reject\w*|expir\w*|incomplete|limited|restricted|blacklisted|will stop|not (submitted|updated|verified|linked)|could not verify|pending|un(usual|authori[sz]ed|known) (sign ?in|log ?in|activity|transaction|access)|suspicious (sign ?in|log ?in|activity|transaction))\b/,
    /\b(band|block|freeze|suspend|expire)\b.{0,15}\b(ho|kar)\b|\b(link|update|complete|poora) nahi\b/,
    /(बंद|ब्लॉक|फ्रीज|निलंबित|समाप्त|अपडेट नहीं|लिंक न)/,
  );
  if (has(f, /\baadhaa?r\b.{0,25}\bblocked\b/) && has(f, /\blegal action\b/)) return { strength: "strong", reasons: ["threatens to block your Aadhaar or PAN over a payment, which no company can do"] };
  if (has(f, /\bsim ?team\b|\b(bsnl|jio|airtel|vi) team\b/) && threat && CALL_NOW.test(f.words) && !f.realLinks.length) return { strength: "strong", reasons: ["says your SIM will be blocked and tells you to call"] };
  const poses = has(f, /\bbank manager\b|\b(head office|customer care|bank) se bol\b|\bspeak(ing)? (to|with|from).{0,15}\bbank\b/);
  const how = asks(f);
  const details = has(f, /\b(update|verify|confirm)\b.{0,30}\b(bank details|kyc|pan|aadhaa?r)\b|\b(bank details|kyc|pan( card)?|aadhaa?r)\b.{0,20}\b(update|verify|link)\b/);
  if (!threat && details && f.unknownLinks.length) return { strength: "strong", reasons: ["wants you to \"update\" your bank or ID details", ...how] };
  if (!threat && !(poses && f.asksSecret)) return null;
  // Refund and prize stories also mention accounts; they have their own rules.
  if (how.length) return { strength: "strong", reasons: found(threat ? "says your account, card or SIM will be blocked or has a KYC problem" : "claims to call from your bank", ...how) };
  const toUpdate = /\b(kyc|pan|aadhaa?r)\b/.test(f.words) && !f.realLinks.length;
  if (toUpdate && (CALL_NOW.test(f.words) || /\b(link|click)\b/.test(f.words)) && /\b(closed|block(ed|ing)|suspended|deactivated)\b/.test(f.words) && !has(f, /\bbranch\b/)) {
    return { strength: "strong", reasons: ["says your account, card or SIM is blocked over KYC, PAN or Aadhaar details, and tells you to call or open a link"] };
  }
  const branch = has(f, /\b(branch|bank'?s (official )?app|as per your request|not requested by you|official app)\b/, /(शाखा)/);
  const willClose = has(f, /\b(will|shall) be (blocked|suspended|closed|deactivated|frozen)\b|\b(band|block|freeze) ho jay\w*/, /(बंद|ब्लॉक|फ्रीज) (हो|कर)/);
  if ((f.urgent || willClose) && !branch && !f.realLinks.length && has(f, /\b(update|verify|re-?verify|complete|submit|click|call|contact|link)\b/, /(अपडेट|सत्यापन|क्लिक|कॉल|पूरा)/)) {
    return { strength: "weak", reasons: ["threatens to block your account or card and rushes you to act"] };
  }
  return null;
};

const electricity: Rule = (f) => {
  const supply = has(
    f,
    /\b(electricity|electric|bijli|bijlee|power (supply|connection|to your)|\w+ power|light|(smart )?meter|gas (supply|connection|bill|officer)|bescom|bses|msedcl|mseb|mahadiscom|torrent|uppcl|tneb|tangedco|igl|mgl)\b/,
    /(बिजली|मीटर|गैस (कनेक्शन|आपूर्ति))/,
  );
  if (!supply) return null;
  // Planned power cuts for repairs are announced the same way, and ask for nothing.
  if (has(f, /\b(maintenance|repair|transformer|load ?shedding|shut ?down)\b/, /(मरम्मत|रखरखाव)/)) return null;
  const cut = has(
    f,
    /\b(disconnect\w*|(lose|line) (connection|cutting)|(be|get) (cut|removed|stopped)|goes off|suppl(y|ies) stops?|cut off)\b/,
    /\b(kaa?t|band)\b.{0,12}\b(ja\w*|di|diya|ho|kar)\b/,
    /(काट|कट जा|बंद (हो|कर))/,
  );
  if (!cut) return null;
  const how = asks(f);
  if (how.length || (TOKEN_FEE.test(f.words) && f.tapsLink)) {
    return { strength: "strong", reasons: found("threatens to cut your electricity or gas", ...how, TOKEN_FEE.test(f.words) && "asks for a tiny payment, which is how they capture your card or UPI details") };
  }
  if ((CALL_NOW.test(f.words) || has(f, /\b(electricity|power|gas) officer\b/)) && f.urgent && !f.realLinks.length) return { strength: "strong", reasons: ["threatens to cut your electricity or gas and tells you to call an \"officer\" or a number"] };
  if (has(f, /\b(tonight|officer|immediately|in \d+ (hours?|min\w*))\b/, /\baaj raat\b/, /(आज रात|अधिकारी)/) && !f.realLinks.length) {
    return { strength: "weak", reasons: ["threatens to cut your electricity or gas within hours"] };
  }
  return null;
};

const parcel: Rule = (f) => {
  const item = has(
    f,
    /\b(parcel|package|packet|courier|shipment|consignment|speed ?post|india ?post|fed ?ex|dhl|blue ?dart|dtdc|delhivery|ecom ?express|deliver\w*|saman|jewell?ery)\b/,
    /(पार्सल|कूरियर|पैकेज|पैकेट|डाक)/,
  );
  if (!item) return null;
  const crime = has(f, /\b(drugs?|mdma|narcotics|illegal|contraband|passports|seized|arrest|crime branch)\b/, /(ड्रग्स|गैरकानूनी|अवैध)/);
  const customs = has(f, /\b(customs?|clearance|airport)\b/, /(कस्टम|सीमा शुल्क)/);
  const problem = has(
    f,
    /\b(on hold|hold (hai|par)|held|detained|undelivered|pending|return(ed)?|go back|re-?deliver\w*)\b/,
    /\b(could not|couldn'?t|unable|not able|failed|attempted)\b.{0,30}\b(deliver\w*|to|twice)\b/,
    /\b(address|house number|pin code)\b.{0,30}\b(incomplete|incorrect|wrong|missing|not clear|update|details|galat)\b|\b(incomplete|incorrect|wrong|missing|update|correct|confirm|fix)\b.{0,20}\b(address|delivery location|house number|pin code)\b/,
    /\b(pata|ghar ka number|address)\b.{0,12}\bgalat\b|\bwapas ja\b|\bdobara deliver\w*/,
    /(रुका|अटका|अधूरा|गलत|वापस भेज|पता.{0,10}(अपडेट|ठीक)|असफल)/,
  );
  const how = asks(f).filter((a) => !a.startsWith("gives a personal"));
  const fee = has(f, FEE) && f.money && !has(f, /\b(cod|cash on delivery)\b/);
  if (crime && has(f, /\b(customs?|police|officer|crime branch|seized|arrest|cbi|narcotics)\b/, /(पुलिस|कस्टम)/)) {
    return { strength: "strong", reasons: ["claims a parcel in your name has drugs or illegal items, to scare you into a call with a fake officer"] };
  }
  if (f.callForwarding || (f.asksSecret && !has(f, /\bagent only\b/))) return { strength: "strong", reasons: ["uses a delivery as an excuse", ...how] };
  if (fee && (customs || problem)) return { strength: "strong", reasons: found("says a parcel is stuck", "asks for a fee to release or redeliver it", ...how) };
  if (problem && (how.length || TOKEN_FEE.test(f.words))) return { strength: "strong", reasons: found("says a delivery failed or an address is wrong", ...how, TOKEN_FEE.test(f.words) && "asks for a tiny payment, which is how they capture your card or UPI details") };
  if (has(f, /\bupdate\b.{0,30}\b(address|location)\b/, /\bpata\b.{0,12}\bgalat\b/, /पता/) && problem && f.urgent && !f.realLinks.length) return { strength: "weak", reasons: ["says an address is wrong and rushes you to a link"] };
  return null;
};

/** Work that is itself the crime, or that you have to buy. */
const jobTrap: Rule = (f) => {
  // "Deposit 200, earn 100, withdraw 300": the prepaid task ladder.
  const phonePack = has(f, /\b\d* ?gb\b|\bvalidity\b|\bunlimited calls?\b|\b(airtel|jio|vi|bsnl) app\b|\bcoupons?\b/);
  if (!phonePack && has(f, /\b(recharge|top ?up|deposit|invest)\b.{0,12}\d{3}.{0,30}\b(earn|get|withdraw|commission|profit|receive|return)\b.{0,12}\d{2}/, /\b\d{3,6}\b.{0,14}\b(jama|deposit|recharge|invest)\b.{0,30}\d{3,6}.{0,20}\b(milega|milenge|wapas|withdraw|payenge|paye)\b/, /(जमा|रिचार्ज).{0,25}\d{3}.{0,20}(निकाल|वापस|मिलेंगे)|\d{3}.{0,8}जमा.{0,20}\d{3}.{0,10}(वापस|मिलेंगे)/)) {
    return { strength: "strong", reasons: ["wants you to deposit money first to earn more back"] };
  }
  // "Your balance is frozen, pay to withdraw": what the same groups say once you try to take money out.
  if (
    has(f, /\b(frozen|froze|freeze|locked?|lock kar|paused|wrong order|galat order|merged order|(your|aapka) (credit )?score)\b/) &&
    has(f, /\b(pay|add|deposit|complete|recharge)\b.{0,40}\d{3}/, /\d{3}.{0,25}\b(bharo|jama|karna padega|order)\b/) &&
    has(f, /\b(withdraw\w*|platform|earlier deposits|orders?|reach(es)? your bank|bank mein aa|paisa doob\w*)\b/)
  ) {
    return { strength: "strong", reasons: ["wants more money before it lets you take your own out"] };
  }
  // Passing other people's money through your account, or lending the account itself.
  const passesMoney =
    has(f, /\b(receive|collect|aayenge|aayega|aaega|credit)\b.{0,60}\b(accounts?|payments?|funds|upi)\b/, /\b(accounts?|khat[ae])\b.{0,30}\b(aayenge|aayega|aaega|receive)\b/, /(खाते|अकाउंट).{0,20}(आएंगे|आएगा)/, /\bhum paisa dalenge\b/, /\b(payments?|money)\b.{0,20}\b(comes?|coming)\b.{0,15}\baccount\b/) &&
    has(f, /\b(transfer|forward|send|aage bhej\w*|withdraw)\b/, /आगे (भेज|ट्रांसफर)/, /\baage bhej/) &&
    has(f, /\b(commission|keep(ing)?|percent)\b|\d ?%/, /कमीशन/);
  const lendsAccount = has(f, /\b(open|rent|give|provide|share|kiraye?)\b.{0,40}\b(bank|current|savings?) (account|khata)\b.{0,80}\b(login|commission|rent|per account|monthly|atm|passbook)\b/, /खाता किराए पर/, /\b(bank |current )?(account|khata)\b.{0,20}\b(on rent|rent (par|pe|out)|kiraye? (par|pe))\b/);
  if ((passesMoney && has(f, /\b(commission|keep(ing)?|agent|part[- ]?time|kaam|job)\b/, /कमीशन/)) || lendsAccount) {
    return { strength: "strong", reasons: ["wants to move money through your bank account, which is how stolen money is hidden and can get you arrested"] };
  }
  // Paying for a post: "backdoor entry", "bina interview, sirf Rs 80,000 dena hai".
  if (has(f, /\bback ?door\b/, /\b(bina|without|no) (kisi )?(interview|exam)\b/, /\b(naukri|job|joining|bharti|selection) pakk[ai]\b/, /\b(exam ki zarurat nahi|andar ki seat|inside contact|management quota|direct appointment|seedhi bharti)\b/, /(बिना).{0,10}(इंटरव्यू|परीक्षा)/) && has(f, /\b(pay|cost|kharcha|dena|dene|deposit|remit|bhej\w*)\b.{0,30}\d{3}|\d{3}.{0,12}\b(dena|dene|do|jama|pay)\b/, /\d{3}.{0,15}(देना|जमा|दें)/)) {
    return { strength: "strong", reasons: ["sells you a job, which no real employer does"] };
  }
  // Pyramid selling, where the income is other people's joining money.
  if (has(f, /\b(people|members|log)\b.{0,20}\b(under you|you bring|join kar\w*)\b/, /\bteam bana\w*/, /\badd(ing)? \d+ (people|members)\b/) && has(f, /\b(joining|starter)\b.{0,12}\b(kit|pack|fee)\b|\bproduct kharid\w*|\bincome\b|\bcommission\b/)) {
    return { strength: "strong", reasons: ["earns only by getting more people to pay and join"] };
  }
  if (has(f, /\brecharge\b.{0,60}\baccount\b/) && has(f, /\bcommission\b/) && has(f, /\b(orders?|tasks?)\b/)) {
    return { strength: "strong", reasons: ["wants you to pay in money before you can take out what you \"earned\""] };
  }
  return null;
};

const job: Rule = (message) => {
  const f = withoutNoFee(message);
  const trap = jobTrap(f);
  if (trap) return trap;
  const work = has(
    f,
    /\b(part[-/ ]*(time|job)|full[-/ ]*(time|job)|work(ing)? (from|at|on the) home|project manager|selected for the post|appointment letter|dear candidate|form filling|shortlisted|hr team|onboarding|salary|joining letter|final list|vacanc\w*|copy paste work|assignment|helpers? needed|work visa|bank account kiraye|aapko chuna|biodata|(make|earn) money|easily earn|your application for|wfh|home[- ]based|jobs?|hiring|recruit\w*|vacanc\w*|resume|offer letter|joining|selected in|ground staff|data entry|captcha|online assistants?|interview|work online|online work|visa and stay)\b/,
    /\b(ghar baithe|ghar se|kaam|naukri|selection ho|packing ka)\b/,
    /(अंतिम सूची|जॉइनिंग लेटर|सीट पक्की|बायोडाटा|आपको चुना|प्रोजेक्ट|टास्क|घर बैठे|नौकरी|भर्ती|काम|जॉइनिंग|पार्ट टाइम|जॉब)/,
  );
  const clicks = has(
    f,
    /\b(lik(e|ing)|subscrib\w*|rat(e|ing)|review(s|ing)?|follow|views)\b.{0,40}\b(youtube\w*|videos?|google maps?|hotels?|restaurants?|instagram|products?|page|channel)\b/,
    /\b(youtube\w*|videos?|instagram|google maps?|hotels?)\b.{0,30}\b(lik(e|ing)|subscrib\w*|rat(e|ing)|review\w*|follow)\b/,
    /\b1 like\b|\b(trial|prepaid|merchant|vip) (tasks?|orders?)\b|\btask \d+\b/,
    /(वीडियो|यूट्यूब|इंस्टाग्राम|पेज).{0,20}(लाइक|फॉलो|सब्सक्राइब)/,
  );
  if (!work && !clicks) return null;
  const quickPay = has(
    f,
    /\d[\d,k]*\s*(\/-)?\s*(\/|per|a|each|every)\s*(day|task|like|video|review)\b|\b(earn|kama\w*|pay|payment|get|milega|income)\b.{0,40}\b(daily|per day|a day|instant\w*|roz|each task)\b|\b(daily|roz)\b.{0,25}\d{3}/,
    /\b1 like\b/,
    /\d[\d,k]*\s*\+?\s*(rs\.?|inr|rupees?|rupaye|pesos?|taka|[a-z]{2,3})?\s*(per|a|each|every|in a)[ -]?(day|hour)\b/,
    /\bearn\b.{0,12}\d{4}.{0,14}\btoday\b|\bwork from home (&|and) earn\b.{0,12}\d{3}/,
    /\b(daily|per day|day|one day) (salary|commission|income|wages?|payment|earning)\b.{0,30}\d{3}/,
    /(रोज|प्रतिदिन|हर दिन).{0,25}\d{3}|\d{3}.{0,15}(रोज|प्रतिदिन|हर दिन)/,
  );
  const upfront = has(
    f,
    /\b(registration|reg\.?|security|activation|form|training|laptop|processing|uniform|kit|id card|joining|visa|seat|refundable)\b.{0,40}\b(fees?|charges?|deposit|jama|advance|(rs\.?|₹) ?\d)/,
    /\b(pay|deposit|transfer|send|bhej\w*)\b.{0,25}(\brs\.?|₹|\binr|\d{3}).{0,60}\b(registration|security|seat|training|laptop|uniform|joining|kit|visa|advance|id card|processing|project security|medical|offer letter|company account|verification)\b/,
    /\b\d{3,5}\b.{0,25}\b(activation|registration|form fees?|charge)\b/,
    /\b(withdraw|unlock)\b.{0,60}\bdeposit/,
    /\b(pay|remit|deposit)\b.{0,20}\b(work permit|visa|medical|agent)\b.{0,20}\b(fee|charge)/,
    /\bpassport\b.{0,20}\d{3}.{0,12}\b(lekar|deposit)\b/,
    /\b(uniform|gate pass|medical( test)?|police verification|visa( processing)?|software licen[cs]e|material|id card)\b.{0,30}\b(fees?|charges?|costs?|ke)\b.{0,20}\d{3}/,
    /\d{3}.{0,8}\b(advance|security)\b.{0,8}\b(do|jama|as)\b|\b(pay|jama)\b.{0,14}\d{3}.{0,8}\b(penalty|project security)\b/,
    /(वर्दी|सिक्योरिटी|मेडिकल|सत्यापन).{0,30}\d{3}|\d{3}.{0,8}सिक्योरिटी/,
    /(फीस|शुल्क|रजिस्ट्रेशन|पंजीकरण).{0,25}(\d|जमा|भेज)|\d.{0,15}(शुल्क|फीस).{0,15}(जमा|भेज|दें)/,
  );
  const contact = f.chatLink || f.mobile || f.foreignNumber || f.unknownLinks.length > 0 || has(f, WHATSAPP, /\b(telegram|whats ?app|msg karo|reply (yes|1)|contact me|add me)\b/, /(टेलीग्राम|व्हाट्सएप)/);
  const buys = has(f, /\b(buy|purchase|kharid\w*)\b.{0,50}\b(equipment|laptop|starter pack|kit)\b/);
  if (work && (buys || has(f, /\bdeposit\b.{0,20}\d{3}.{0,20}\bsecurity\b/))) return { strength: "strong", reasons: ["asks you to pay before you start work"] };
  if (work && (f.asksSecret || has(f, /\botp\b.{0,40}\bshare it\b|\bnet ?banking (details|password|id)\b/))) return { strength: "strong", reasons: ["uses a job offer to get your OTP or bank login"] };
  if (upfront) return { strength: "strong", reasons: ["asks you to pay before you start work"] };
  if (clicks && f.words.length < 900 && (quickPay || f.money || has(f, /\b(get paid|paid per|salary|earn)\b/))) return { strength: "strong", reasons: ["offers money for liking, rating or following things online"] };
  if (quickPay && contact && f.words.length < 900) return { strength: "strong", reasons: found("promises easy daily money", f.foreignNumber ? "contacts you from a foreign number" : "moves you to WhatsApp, Telegram or a personal number") };
  // "Your resume has been approved and the salary is 16000", from a company you never wrote to.
  const picked = has(f, /\b(resume|cv|application|request|interview)\b.{0,60}\b(approved|passed|reviewed|selected)\b.{0,60}\bsalary\b.{0,12}\d{3}/, /\b(passed|cleared)\b.{0,25}\b(interview|resume|cv)\b.{0,60}\bsalary\b/, /\b(u|you) (are|have been) (selected|noticed|selection)\b.{0,50}\b(work from home|home based|part[-/ ]*(time|full))/);
  const chosen = has(f, /\b(aap ?(ko)?|aapki|aapka) .{0,30}\b(chuna|select ho|selected|joining ho)\b|\b(chosen|has picked your profile|your number was shortlisted)\b/, /(आपको चुना|बायोडाटा चुन|नौकरी पक्की)/);
  if (chosen && (f.chatLink || f.mobile || has(f, WHATSAPP, /\btelegram\b/, /(व्हाट्सएप|टेलीग्राम)/)) && !f.realLinks.length) return { strength: "weak", reasons: ["says you were picked for a job and moves you to a chat or personal number"] };
  if (picked && !f.realLinks.length) return contact ? { strength: "strong", reasons: ["says you were picked for a job you never applied for", "sends you to a chat, number or unknown link"] } : { strength: "weak", reasons: ["says you were picked for a job you may never have applied for"] };
  if (work && quickPay && !f.realLinks.length && has(f, /\b(click|apply|link|reply|add|contact|join|phone)\b/)) return { strength: "weak", reasons: ["promises easy daily money"] };
  // A big company's "interview letter" to download. The real ones write from their own site.
  const bigName = has(f, /\b(tata|reliance|mahindra|adani|infosys|wipro|airport|indigo|railways?)\b/);
  if (work && bigName && f.unknownLinks.length && !f.realLinks.length && has(f, /\b(short ?-?listed|selected|profile is match\w*|profile match\w*)\b|\b(interview|call|offer|joining) letter\b/)) {
    return { strength: "strong", reasons: ["uses a big company's name for an interview you never applied for", "sends you to a link that isn't that company's site"] };
  }
  if (work && f.foreignNumber) return { strength: "weak", reasons: ["offers a job from a foreign number"] };
  if (quickPay && has(f, /\b(no experience|from home|ghar baithe|guaranteed)\b/, /(घर बैठे)/)) return { strength: "weak", reasons: ["promises easy daily money from home"] };
  return null;
};

const upiRefund: Rule = (f) => {
  const mistake = has(
    f,
    /\b(by mistake|mistakenly|accidentally|accidently|wrong (number|account|upi)|extra|excess|too much)\b/,
    /\b(galti se|galat (number|account|khate))\b/,
    /(गलती से|गलत (नंबर|खाते))/,
  );
  const sent = has(
    f,
    /\b(sent|send|transfer\w*|paid|deducted|credited|sender)\b/,
    /\b(bhej\w*|chal[ae] ga\w*|ho ga?ya|aa ?ye?)\b/,
    /(भेज|चल[ेा] गए|ट्रांसफर)/,
  );
  const giveBack = has(
    f,
    /\b(please|plz|pls|kindly|can you|could you|must|to get it back)\b.{0,30}\b(return|refund|send (it )?back|send|transfer|open)\b|\bwe will refund\b/,
    /\b(wapas|vapas|refund|return|lauta)\b.{0,12}\b(kar\w*|do|dijiye|de|bhej\w*)\b/,
    /(वापस|लौटा).{0,12}(कर|भेज|दे|दीजि)/,
  );
  const toReceive = has(
    f,
    /\b(receive|get (the|your|it|back)|refund|cashback|money will come|you will get|reward)\b/,
    /\b(paisa|paise|refund|cashback)\b.{0,40}\b(aa ?ja\w*|mil\w*|receive|aayega|aaya)\b/,
    /(रिफंड|कैशबैक|पैसे पाने|पैसा खाते|पैसे मिल)/,
  );
  const entersPin = has(
    f,
    /\b(enter|put|type|use|confirm|with)\b.{0,30}\bpin\b/,
    /\bpin\b.{0,10}\b(da+l\w*|dab\w*|enter)\b/,
    /पिन.{0,10}(डाल|दर्ज)/,
  );
  const approves = has(f, /\b(accept|approve)\b.{0,25}\brequest\b|\brequest\b.{0,60}\b(accept|approve)\b|\bcollect request\b|\brequest accept\b/) || has(f, /\bqr\b|\bscan the code\b|क्यूआर/);
  const refund = has(f, /\b(refund|cashback|excess amount)\b/, /(रिफंड|कैशबैक)/);
  if (toReceive && entersPin) return { strength: "strong", reasons: ["says you must enter your UPI PIN to receive money. A PIN only ever sends money out"] };
  if (approves && has(f, /\b(refund|receive|money will come|you will get)\b/, /\bpaise?a? (receive|mil)/, /(रिफंड|पैसे पाने)/) && !has(f, /\bpay\b.{0,20}\bget\b/)) {
    return { strength: "strong", reasons: ["wants you to scan a QR code or approve a request to receive money. Both only send money out"] };
  }
  if (approves && f.unknownLinks.length) return { strength: "strong", reasons: ["wants you to approve a payment request through a link. Approving only sends money out"] };
  if (refund && f.remoteApp) return { strength: "strong", reasons: ["wants you to install an app that lets a stranger control your phone, to \"process\" a refund"] };
  if (mistake && sent && giveBack && f.money) {
    const pressed = f.upiId || f.mobile || has(f, /\b(hospital|urgent|emergency|fees|mother|papa|remaining amount)\b/, /(अस्पताल)/);
    return { strength: pressed ? "strong" : "weak", reasons: found("says money reached you by mistake and asks you to send it back", (f.upiId || f.mobile) && "wants it sent to a number or UPI ID they give you") };
  }
  // Tax refunds have their own rule, with advice that fits them.
  if (refund && !has(f, /\bincome\W{0,2}tax\b|\btax ?payer\b/) && has(f, /\b(failed|pending|on hold|tap|claim|approved|waiting)\b/, /(तैयार|क्लिक)/) && (f.unknownLinks.length || (f.upiId && f.tapsLink) || f.asksSecret)) {
    return { strength: "strong", reasons: ["offers a refund you have to claim", ...asks(f)] };
  }
  return null;
};

/** Shop loyalty offers: points or money off once you spend an amount, "300 bonus points on Rs 1500 shopping". Fake rewards ask for no purchase. */
const SPEND_FIRST = /\b(on|above|over|min(imum)?|worth)( of)? (rs\.?|inr|₹) ?\d[\d,]*(\/-)? (bill|shopping|purchase|spend|order)\b/;

/** Lottery texts want your name, age and address by reply. Job adverts ask for the same, so they are left out. */
const DETAILS = [/\bnames?\b/, /\bage\b/, /\badd(ress|res)?s?\b/, /\b(mobile|phone|contact|mob)\b/, /\boccup\w*/, /\b(state|country)\b/, /\b(sex|gender)\b/, /\b(bank|ifsc|a\/c no)\b/, /\be?mail\b/];
const BIG_MONEY = /\d ?(crores?|cr|lakhs?|lacs?|million)\b|\bcrores?\b/;

/** Money that is already yours, except for one step: a win, a stranger's fund, or a "credit" on hold. */
const windfall = (f: MessageFacts): RuleMatch | null => {
  if (f.words.length > 1200) return null;
  const jobAdvert = has(f, /\b(salary|ctc|lpa|vacanc\w*|hiring|interview|per month)\b/);
  const wantsDetails = has(f, /\b(send|submit|provide|give|message|reply|whats ?app)\b/) && DETAILS.filter((d) => d.test(f.words)).length >= 3;
  const promised = has(f, /\b(selected|awarded?|winn?\w*|won|wins|prize|promo\w*|lott\w*|draw|fund|compensation|has got|to receive|claims?)\b/);
  if (BIG_MONEY.test(f.words) && promised && !jobAdvert && (wantsDetails || (/\bname\b/.test(f.words) && /\b(bank|ifsc|a\/?c)\b/.test(f.words)))) {
    return { strength: "strong", reasons: ["promises you a huge sum and asks for your personal details to release it"] };
  }
  const stranger = has(f, /\b(my name is|i am|i'm|i have|i want|my fund|my late|partner with you)\b/);
  if (stranger && has(f, /\b(charity|donat\w*|less privileged?|transfer to you|partner with you|invest in (india|your country))\b/) && has(f, /\b(contact|e?mail|get back|reply)\b/) && has(f, /\b(million|dollars?|pounds?|urgn?e?nt\w*|need (your|ur)|crores?)\b/)) {
    return { strength: "strong", reasons: ["is a stranger offering to send you a large sum of money"] };
  }
  const credit = has(f, /\bcredit(ed)?\b/) && has(f, /\b(a ?\/ ?c|account|bank|upi|wallet|vpa)\b/);
  if (credit && has(f, /\b(hold|not clear\w*)\b/) && has(f, /\b(pay|deposit)\b.{0,50}\b(charges?|gst|tax|fees?)\b/)) {
    return { strength: "strong", reasons: ["says money for you is on hold until you pay a charge"] };
  }
  if (credit && has(f, /\b(click|download|tap)\b.{0,20}\bto (receive|get|claim)\b/) && !f.realLinks.length) {
    return { strength: "strong", reasons: ["says money was credited but you have to click or download something to receive it. Money that has arrived needs no step from you"] };
  }
  const oneStep = has(f, /\b(register|join|claim) (now|here)\b|\bwithdraw\w*\b|\bdirect\w* (your|ur) (ac|a\/c|account|bank)\b|\b(by|simply|just) (simply )?verifying (your|ur) (pan|kyc|aadhaa?r)\b/);
  const cashWaiting = has(f, /(₹|\brs\.?|\binr) ?\d[\d,.o]{2,}.{0,45}\b(credited|transferred)\b|\b(credited|transferred) (up ?to |with )?(₹|rs\.?|inr) ?\d[\d,]{3,}/);
  if (cashWaiting && oneStep && !f.realLinks.length && !has(f, /\b(atm|debited|withdrawal of|withdrawn)\b/)) {
    return { strength: "weak", reasons: ["says money is ready in your account or wallet and pushes you to register or claim it"] };
  }
  return null;
};

const prize: Rule = (f) => {
  const money = windfall(f);
  if (money?.strength === "strong") return money;
  const bait = has(f, /\b(you('ve| have)? won|jeet\w* (chuke|gaye|liya|h(ai|o))|lottery jeet\w*|winner|lottery|lucky draw|jackpot|prize|kbc|free (iphone|gift|recharge))\b/, /(इनाम|लॉटरी|जीत (गए|चुके|लिए))/);
  const offer = has(f, /\b(cashback|reward points?|gift (card|voucher|hamper)|bonus)\b/, /(कैशबैक)/);
  const claim = has(f, /\b(claim|redeem|collect|expire\w*|click|share|enter)\b/, /(क्लिक|पाने|दावा)/);
  const how = asks(f);
  const shopOffer = SPEND_FIRST.test(f.words) && !f.asksSecret && !f.upiId && !f.mobile && !f.foreignNumber && !f.chatLink && !f.apk && !f.remoteApp;
  if (bait && (claim || how.length || has(f, FEE))) return { strength: "strong", reasons: ["says you won something you never entered", ...how] };
  if (offer && claim && how.length && !shopOffer) return { strength: "strong", reasons: ["offers rewards you have to claim", ...how] };
  // The fake shopping "lucky draw" that has gone round for years: a car or lakhs from Snapdeal, Flipkart or Meesho.
  const draw = has(f, /\b(1st|2nd|first|second|bumper|guaranteed cash|mega) (prize|priz|winner|runner up|draw|drow)\b/, /\b(bumper|luc?kk?y) (draw|drow|contest)\b/) && (has(f, /\b(tata|mahindra|car|safari|xuv)\b/) || BIG_MONEY.test(f.words)) && has(f, /\b(you|your|u|ur|dear|sir|congrat\w*)\b/);
  const youWon = has(f, /\byou('ve| have)? won\b(?!')/) && (f.money || f.company);
  if ((draw || youWon) && has(f, /\b(call|contact|book now|helpline|registration)\b/) && !has(f, /\b(auction|bid|seller|pick ?up)\b/) && !f.realLinks.length) return { strength: "strong", reasons: ["says you won something you never entered", ...how] };
  if (has(f, /\b(mobile|phone|whats ?app) (no|number)\b.{0,20}\b(won|wins?|winner)\b/)) return { strength: "strong", reasons: ["says your phone number won a prize", ...how] };
  if (has(f, /\b(your|ur) winning (parcel|prize|amount)\b/)) return { strength: "weak", reasons: ["says you won something you never entered"] };
  if (has(f, /\brewards? points?\b.{0,40}\b(into|for|in) cash\b/) && has(f, /\b(register\w*|download|app)\b/) && !f.realLinks.length) return { strength: "weak", reasons: ["offers cash for reward points if you register or install an app"] };
  return money;
};

const challan: Rule = (f) => {
  if (!has(f, /\b(e-?challan|traffic (fine|challan|violation)|rto|vahan|parivahan)\b/, /(चालान)/)) return null;
  const how = asks(f);
  if (how.length) return { strength: "strong", reasons: ["says you have an unpaid traffic fine", ...how] };
  return !f.realLinks.length && has(f, /\b(pay|download|click)\b/) ? { strength: "weak", reasons: ["says you have an unpaid traffic fine, without a link to the government's site"] } : null;
};

const arrest: Rule = (f) => {
  const authority = has(
    f,
    /\b(cbi|ncb|narcotics|police|cyber ?(cell|crime)( department)?|crime branch|customs|trai|supreme court|high court|enforcement directorate|law enforcement|investigat\w* (team|officer)|inspector)\b/,
    /(सीबीआई|पुलिस|साइबर|क्राइम ब्रांच|कस्टम|ईडी|अदालत|इंस्पेक्टर)/,
  );
  const accused = has(
    f,
    /\b(digital arrest|arrest\w*|warrant|money laundering|drugs?|illegal|obscene|as(h)?leel|suspect|(telecom |digital |cyber |financial )?fraud (case|complaint|investigation)|criminal (case|complaint)|case (register\w*|filed)|legal action|misuse)\b/,
    /\bcomplaint\b.{0,20}\b(mili|aayi|against|register hui)\b/,
    /(डिजिटल अरेस्ट|गिरफ्तार|वारंट|मनी लॉन्ड्रिंग|ड्रग्स|अवैध|केस दर्ज|कानूनी कार्रवाई)/,
  );
  const you = has(
    f,
    /\b(your|you are|in your name|aap(ka|ke|ki|ko)|apka|apke|apki)\b/,
    /(आपके|आपका|आपकी|आपको)/,
  );
  const live = has(
    f,
    /\bbol (raha|rahi|rahe)\b|\b(stay on|video|skype) ?(the )?(call|line)?\b|\b(call mat kat\w*|connect|cooperate|verify kar\w*|baat kar\w*|press \d)\b/,
    /(बोल रहा|बोल रही|वीडियो कॉल|कॉल मत काट|बात करें)/,
  );
  if (has(f, /\bdigital arrest\b/, /डिजिटल अरेस्ट/) || (accused && you && (authority || live))) {
    return { strength: "strong", reasons: ["claims the police or another agency has a case against you"] };
  }
  if (accused && you && has(f, /\b(money laundering|criminal|telecom fraud|digital fraud|khilaa?f|misuse)\b/, /(मनी लॉन्ड्रिंग)/)) return { strength: "weak", reasons: ["accuses you of a crime to frighten you"] };
  if (authority && live && f.words.length < 400) return { strength: "weak", reasons: ["claims to be from the police or an investigating agency and wants to talk now"] };
  if (has(f, /\b(hire a lawyer|legal case id|law firm)\b/) && has(f, /\blegal (proceedings|case|notice)\b/) && f.mobile) return { strength: "weak", reasons: ["threatens you with a court case and gives a personal number to call"] };
  return null;
};

/**
 * Fake loans, and the loan apps that threaten borrowers. Real lenders also send "pre-approved" offers with short
 * links, so an offer alone is never enough: it needs a fee, a threat, or an approval nobody asked for.
 */
const LENDERS = /\b(tata capital|idfc|federal bank|bajaj|navi|kredit ?bee|kissht|money ?view|money ?tap|m ?pokket|fibe|early ?salary|smart ?coin|olyv|true ?balance|cashe|home credit|muthoot|manappuram|mahindra|l&t|iifl|indusind|rbl|yes bank|union bank|indian bank|central bank|bank of|bandhan|cred|pay ?sense|lending ?kart|hero fin|shriram|cholamandalam|aditya birla|piramal|poonawalla|dhani|bank ?bazaar|paisa ?bazaar|cars24|lic)\b/;
const loan: Rule = (message) => {
  const f = withoutNoFee(message);
  if (!has(f, /\bloans?\b|\bloanamount\b|\bkarz\w*\b|\bqarz\b|\bbusinessloan\w*/, /(लोन|ऋण|कर्ज)/)) return null;
  const threat = has(
    f,
    /\b(contact|call|inform|notify|message|msg|tell|send)\w*\b.{0,30}\b(all )?(your |ur )?(family|relatives|friends|contacts?( list)?|colleagues|office|parents)\b/,
    /\b(contact list|family|relatives|rishtedar\w*|ghar ?wal\w*|contacts?|friends)\b.{0,40}\b(call|bhej\w*|bata\w*|msg|message|viral)\b/,
    /\b(contacts?|relatives|family|office|ghar)\b.{0,30}\b(batayenge|call jayega|will be told|be told)\b/,
    /\b(photos?|pics?|nudes?|aadhaa?r)\b.{0,40}\b(viral|leak|edit|morph\w*|spread|upload|post)\b/,
    /\b(police (case|station|complaint)|420|fir|arrest\w*|jail|imprison\w*|blacklist|affect\w* your life)\b/,
    /(फोटो|तस्वीर).{0,40}(वायरल|भेज)|(रिश्तेदार|घरवाल|परिवार|कॉन्टैक्ट).{0,30}(फोन|कॉल|भेज|बता)|(पुलिस|एफआईआर|गिरफ्तार|जेल)/,
  );
  const owed = has(f, /\b(due|overdue|repay\w*|unpaid|not (been )?paid|not pay|non[- ]?payment|clear|pay|payment|bhar\w*|chuka\w*|bakaya|baki|jama|loan liya|took a loan|loan lekar)\b/, /(बकाया|लेकर|चुका|भर|जमा|भुगतान)/);
  if (threat && owed && !has(f, /\b(pending|new) loan offer\b/)) return { strength: "strong", reasons: ["threatens you, your family or your contacts over a loan, which lenders in India aren't allowed to do"] };

  // Named lenders also write about late payments, but they don't threaten a visit or a criminal case.
  if (owed && !(f.company || LENDERS.test(f.words)) && !f.realLinks.length && has(f, /\b(law ?suit|penal code|our (staff|team|agent) will (leave|visit|come|reach)|deliberate\w* default)\b/)) {
    return { strength: "strong", reasons: ["threatens a visit or a court case over a loan, without naming a lender you can check"] };
  }

  const feeName = "(processing|insurance|gst|tds|field visit|penalty|correction|sudhar|case registration|file|verification|noc|stamp( duty)?|agreement|registration|approval|activation|legal|token|transfer|release|holding|login|document\\w*|courier|tax|security|advance|first|1st)";
  const fee = has(
    f,
    new RegExp(`\\b(pay|deposit|transfer|send|remit|jama|bhej\\w*|submit)\\b.{0,50}\\b${feeName}( \\w+)? (fees?|charges?|deposit|amount|emi)\\b`),
    new RegExp(`\\b${feeName}( \\w+)? (fees?|charges?|deposit|amount|emi)\\b.{0,45}\\b(pay|paid|deposit|jama|bhej\\w*|dena|de do|dijiye|transfer|send|refund\\w*|before|pehle|pahle|required|bhar\\w*)\\b`),
    /\b(refundable|pehle|first)\b.{0,30}\b(fees?|charges?|deposit|insurance|gst)\b/,
    /\b(add|deposit|pay|recharge|top ?up)\b.{0,20}(\d ?%|\b(rs\.?|inr) ?\d|₹).{0,60}\b(verify|wallet|release|unlock|withdraw|repayment ability|credit score|disburs\w*)\b/,
    /(फीस|शुल्क|चार्ज|जीएसटी|इंश्योरेंस|बीमा).{0,30}(जमा|भेज|दें|दीजि|भर|देना|भुगतान)|(जमा|भुगतान).{0,20}(फीस|शुल्क|चार्ज)/,
  );
  const lender = f.company || LENDERS.test(f.words);
  // "NOC charge Rs 750 baki hai", "GST of Rs 1,100 has to be cleared first": a named charge with a price, no verb needed.
  const pricedFee = has(
    f,
    new RegExp(`\\b(${feeName}|stamp paper|vakil|lawyer)\\b.{0,30}(\\brs\\.?|₹|\\binr) ?\\d`),
    /(\brs\.?|₹|\binr) ?\d[\d,]*.{0,16}\b(for the field visit|field visit|in advance|advance|to register)\b/,
    /\b(emi|kist)\b.{0,12}\badvance\b|\badvance\b.{0,12}\b(emi|kist)\b|\b(two|do) emis?\b.{0,20}\d{3}/,
    /(जीएसटी|टीडीएस|एनओसी|बीमा|फील्ड विजिट|स्टांप|लॉगिन|होल्डिंग|फाइल|पंजीकरण|वकील|किस्त|एडवांस).{0,30}₹ ?\d/,
  );
  if (pricedFee && !lender && !f.realLinks.length && !has(f, /\b(debited|deducted|auto-?debit|laga|bhar di|was paid)\b/)) return { strength: "strong", reasons: ["asks for a charge before the loan is paid out"] };
  if (fee && !f.realLinks.length) return { strength: "strong", reasons: found("asks for a fee before the loan is paid out", f.upiId && "wants it sent to a UPI ID") };
  if (f.asksSecret || f.apk || f.remoteApp) return { strength: "strong", reasons: ["uses a loan as an excuse", ...asks(f)] };

  const scheme = has(f, /\b(yoja?na|yojna|pradhan ?mantri|mudra|msme|pmegp|p\.m\.e\.g\.p|pm (loan|svanidhi)|govt|government|sarkari|scheme)\b|_yoja?na/, /(योजना|मुद्रा|प्रधानमंत्री|सरकारी)/);
  const acts = f.unknownLinks.length > 0 || f.mobile || f.chatLink || has(f, WHATSAPP);
  const act = acts || has(f, /\b(verify|confirm|check|complete|submit|apply|click|claim|withdraw|call|contact|details|now)\b/, /(क्लिक|संपर्क|कॉल|आवेदन)/);
  if (scheme && acts && !f.realLinks.length) return { strength: "strong", reasons: ["uses a government loan scheme's name", "sends you to a number, chat or link that isn't an official site"] };
  const approved = has(
    f,
    /\bloans?\b.{0,60}\b(approved?|sanction\w*|credited|accepted|passed|pass ho|disbursed|ready|manjoor|manzoor)\b/,
    /\b(approved?|sanction\w*|selected|qualified|eligib\w+|got|passed)\b.{0,40}\bloans?\b|selected_under|\bloan from us\b/,
    /(लोन|ऋण).{0,40}(मंजूर|स्वीकृत|पास|अप्रूव)/,
  );
  if ((((approved || scheme) && act) || (approved && scheme)) && !lender && !f.realLinks.length) return { strength: "weak", reasons: ["says a loan is approved or waiting for you, without naming a lender you can check"] };
  const loose = has(f, /\b(no|without|bina|low|bad|kharab)\b.{0,12}\b(cibil|credit (score|check)|documents?|docs|paper\w*|income proof|guarant\w*)\b/, /\b(cibil|credit score)\b.{0,15}\b(kharab|low|bad|zero|problem)\b/, /\baadhaa?r( card)? (par|pe|se)\b/, /\bcibil\b.{0,25}\b(phir bhi|default|hatwa)\b/, /(बिना|खराब|कोई).{0,15}(सिबिल|दस्तावेज|कागज|गारंटी)|सिबिल खराब/);
  if (loose && (f.mobile || f.chatLink || f.foreignNumber || has(f, WHATSAPP, /व्हाट्सएप/)) && !f.realLinks.length) return { strength: "weak", reasons: ["offers a loan to anyone, through a personal number or chat"] };
  if (has(f, /\b(taken|got|borrow\w*|has) (a )?(small )?(loan|money)\b.{0,120}\b(reference|refer\w*|guarantor|emergency contact|your (name|number))\b/, /\b(reference|guarantor)\b.{0,60}\bloan\b/, /\bloan\b.{0,40}\b(reference|guarantor)\b/) && has(f, /\b(pay|bhar\w*|over ?due|due date|recover\w*|outstanding|dena padega|calls)\b/)) return { strength: "weak", reasons: ["pressures you over someone else's loan"] };
  // Lent without asking, then due in days at a much higher sum.
  if (has(f, /\b(credited|disbursed|daal diya|apne aap)\b/) && has(f, /\b(repay|wapas karo|due)\b.{0,30}(\d{3}|\bdays?\b|\bdin\b)|\bdin mein\b.{0,20}\bwapas\b/) && !lender && !f.realLinks.length) return { strength: "weak", reasons: ["claims you owe a loan within days"] };
  return null;
};

/**
 * Money or gifts from the government that you have to claim: "PM Modi has approved ₹2,500 for all citizens",
 * free recharges from a leader, a tax refund you must request. Real schemes pay into the account you registered
 * and link to a .gov.in site, so the claim step outside one is what gives the fake away.
 */
const scheme: Rule = (f) => {
  if (has(f, /\bloans?\b/, /(लोन|ऋण)/) || (f.realLinks.length && !f.unknownLinks.length)) return null;
  const how = asks(f);
  if (has(f, /\bincome\W{0,2}tax\b|\btax ?payer\b|\btax\W?refund\b|\btax excess\w*/) && has(f, /\brefund\w*\b/)) {
    const request = has(f, /\b(submit|file|make)\b.{0,25}\brequest\b/, /\bto claim\b|\bclaim (your|the|it|now|immediately)\b/);
    const waiting = has(f, /\b(over ?due|unclaimed|approved|entitled|eligible|miscalculat\w*)\b/);
    const pushes = has(f, /\b(click|claim|submit|follow)\b/);
    if (request || (waiting && how.length) || (pushes && f.unknownLinks.length)) return { strength: "strong", reasons: found("says a tax refund is waiting for you to claim. Real refunds go straight to the bank account on your tax return", ...how) };
  }
  const official = has(
    f,
    /\b(pm|prime minister|(narendra )?modi|yogi|chief minister|pradhan ?mantri|yojana|yojna|government of india|govt\.?( of india)?|government|sarkar\w*|bjp|congress party|jan ?dhan|ayushman|health card)\b/,
    /(योजना|प्रधानमंत्री|मुख्यमंत्री|मोदी|योगी|सरकार|जन ?धन|जनता पार्टी|कांग्रेस|आयुष्मान)/,
  );
  if (!official) return null;
  const gift = has(
    f,
    /\b(cash (benefit|gift|reward|prize)|free (mobile |phone |jio |airtel )?(recharge|laptops?|scooty|smartphones?|tablets?|cycles?)|financial (help|assistance|aid)|relief fund|welfare fund|benefits? of (rs|₹|inr|pradhan)|muft|\d+ ?(lac|lakh)s? benefits?|subsidy amount)\b/,
    /\bbenefits?\b.{0,12}(₹|\brs\.? ?|\binr ?)\d/,
    /(₹|\brs\.? ?|\binr ?)\d[\d,]*.{0,30}\b(benefit|free|for (all|every)|to (all|every))\b/,
    /\bcredited for\b.{0,30}\d|\b(health card|yojana|yojna)\b.{0,40}\bapproved\b/,
    /(मुफ्त|फ्री|आर्थिक सहायता|भत्ता|सहायता राशि|नकद).{0,60}|\d{3}.{0,12}(रुपये|रुपए).{0,30}(मुफ्त|दिए जा रहे|दी जा रही)/,
  );
  if (!gift) return null;
  // News about a scheme also says "for all citizens"; telling the reader to collect it is what a scam adds.
  const collect = has(
    f,
    /\b(how to claim|claim (your|it|now|this|the)|to claim|(will )?instantly receive|already (claimed|received|got)|submit your details|register (now|here)|check (the |your )?status|get now|form apply|apply (kre|kare|karo|karein))\b/,
    /\b(click|tap)\b.{0,40}\b(link|button|below|here)\b|\bapproved click\b/,
    /(क्लिक|click).{0,40}(कर|लें|प्राप्त|पैसा)|(लिंक|बटन).{0,20}(दबा|क्लिक)|(प्राप्त कर|दावा कर|पैसा.{0,20}खाते में लें)/,
  );
  const everyone = has(
    f,
    /\b(all|every|each)( of)?( the)?( indians?)? ?(citizens?|indians?|users|people|families)\b/,
    /(सभी|हर|पूरे).{0,12}(नागरिक|भारत|भारतीय|बैंक खात|यूजर|परिवार)/,
  );
  if (collect && how.length) return { strength: "strong", reasons: ["offers money or a gift in the government's name that you have to claim", ...how] };
  if (everyone && (f.unknownLinks.length || f.chatLink)) return { strength: "strong", reasons: found("promises money or a gift to everyone in the government's name", ...how) };
  return collect ? { strength: "weak", reasons: ["offers money or a gift in the government's name that you have to claim, without a link to an official site"] } : null;
};

/** "Rent out your roof for a phone tower": a deposit scam that the telecom department and TRAI warn about. */
const tower: Rule = (f) => {
  if (!has(f, /\btowers?\b/, /टावर/) || f.realLinks.length) return null;
  const site = has(f, /\b(roof|chh?at|plot|land|zameen|khet|jagah|install\w*|lagwa\w*|lagan\w*)\b/, /(छत|प्लॉट|जमीन|लगवा)/);
  const pays = has(f, /\b(rent|kiraya|advance|agreement|noc)\b/, /(किराया|एडवांस)/) && has(f, /\b(advance|lakhs?|lacs?|per month|monthly|job|naukri|noc)\b/, /(एडवांस|लाख|महीन|नौकरी)/);
  const papers = has(f, /\b(send|bhej\w*|whats ?app)\b.{0,60}\b(documents?|aadhaa?r|pan)\b|\bdocuments?\b.{0,60}\btower\b/);
  const how = asks(f);
  if (site && pays && (how.length || f.chatLink)) return { strength: "strong", reasons: ["offers rent and an advance for a phone tower on your land or roof", ...how] };
  if (papers && how.length) return { strength: "strong", reasons: ["wants your documents for a phone tower", ...how] };
  return null;
};

/** Asks for money to be sent, in words. "Paid" and "sent" report a payment, so they don't count. */
const SEND_MONEY = [
  /\b(send|transfer|wire|lend|pay|deposit|gpay|google pay|phone ?pe|paytm|arrange|loan)\b.{0,50}(₹|£|\$|€|\brs\b|\binr\b|\brupees?\b|\bmoney\b|\bamount\b|\bcash\b|\bfunds?\b|\bpayment\b|\d{3}|\bbill\b|\blakhs?\b)/,
  /\b(need|want|require|chahiye|chaiye)\b.{0,30}(₹|£|\$|\brs\b|\brupees?\b|\bmoney\b|\bcash\b|\bpaise\b|\d{4})/,
  /(₹|\brs\b|\bpaise\b|\bpaisa\b|\d{3}).{0,40}\b(bhej\w*|daal\w*|dal (do|dijiye|de)|de do|dedo|transfer|chahiye|chaiye|send|gpay|kar do|kardo|kar dijiye)\b/,
  /(पैसे|पैसा|रुपये|रुपए|₹|\d{3}).{0,40}(भेज|डाल|चाहिए|ट्रांसफर|दे दो|कर दो)/,
  /\b(make|process|complete|clear|release)\b.{0,25}\b(payment|transfer|wire)\b/,
  /\b(pay|paying|settle|settling)\b.{0,20}\b(invoice|bill|someone|rent)\b/,
];
/** Says why you can't hear their voice or call the number you know. */
const CANT_TALK = [
  /\b(in|into|stuck in|attending) (a |an |the )?(\w+ ){0,3}(meeting|conference|call|seminar)\b|\bmeeting (mein|me|main) (hu|hoon|hun|busy)\b/,
  /\b(can'?t|cannot|can not|unable to|won'?t be able to|not able to) (\w+ )?(talk|speak|call|take|receive|pick|answer)\b|\b(don'?t|do not|no) (calls?|phone)\b|\bcall (mat|nahi) (kar\w*|kr\w*)\b/,
  /\bonly (have )?access to (my )?(e?-?mail|text\w*|whats ?app)\b|\b(reply|respond) (by|via|through) (e-?mail|text)\b/,
  /\b(mic|microphone|speaker)\b.{0,20}\b(broken|not working|damaged|kharab)\b/,
  /(मीटिंग में|कॉल मत|बात नहीं कर)/,
];
const GIFT_CARDS = /\b(gift ?(cards?|vouchers?)|e-?gift|(amazon|google play|apple|itunes|steam|flipkart) (pay )?(cards?|vouchers?))\b|गिफ्ट (कार्ड|वाउचर)/;

/** A message in the name of your boss, principal or a colleague, usually from a number you don't know. */
const boss: Rule = (f) => {
  const role = has(
    f,
    /\b(this is|i am|i'm|it'?s|main|mai)\b.{0,30}\b(ceo|cfo|md|managing director|director|chairman|chairperson|principal|dean|vice chancellor|founder|manager|boss|hod|collector|commissioner|secretary)\b/,
    /\b(regards|thanks|sent by|from)\W{1,3}[\w .]{0,30}\b(ceo|cfo|md|managing director|director|chairman|principal|dean|founder)\b/,
    /(मैं|मै) .{0,25}(सीईओ|एमडी|डायरेक्टर|प्रिंसिपल|मैनेजर)/,
  );
  const errand = has(
    f,
    /\b(are|r) (you|u) (\w+ )?(available|free|busy|at (your|the) desk|in the office)\b|\b(got|have) a (minute|moment|sec\w*)\b|\b(discreet|special|personal|quick|small) (request|favou?r)\b|\bi have a request\b|\b(quick|urgent|small|important) (task|favou?r|errand|request)\b|\b(task|favou?r|errand|something)\b.{0,30}\b(for me|handle|discreetly|asap|urgently)\b|\b(ek|chhota sa) (zaruri )?kaam\b/,
    /एक (जरूरी )?काम/,
  );
  const secret = has(f, /\b(confidential\w*|discreet\w*|(keep|stay|remain)\w* (this |it )?(\w+ )?(between us|secret|private|to yourself)|surprise|don'?t (tell|inform|discuss|mention)|kisi ko (mat|na))\b/, /(किसी को मत|गोपनीय)/);
  const cantTalk = has(f, ...CANT_TALK);
  const reimburse = has(f, /\b(reimburse\w*|pay (you|u) back|refund you|will (return|give) (it|you)|by (end of day|eod|evening)|shaam (tak|ko)|baad mein de)\b/);
  const buysCards = GIFT_CARDS.test(f.words) && has(f, /\b(buy|get|purchase|pick up|arrange|need|kharid\w*|le (lo|aao)|order|procure)\b/, /(खरीद|ले लो|चाहिए)/);
  const sendsCodes = buysCards && has(f, /\b(scratch\w*|codes?|e-?codes?|claim codes?|photos?|pictures?|pics?|back of)\b/, /(कोड|फोटो)/);
  if (sendsCodes && !f.realLinks.length) return { strength: "strong", reasons: ["asks you to buy gift cards and send the codes. A code is as good as cash and can't be taken back"] };
  if (buysCards && (role || cantTalk || errand || secret || has(f, /\bi('m| am) (very |a bit |quite )?(busy|tied up|occupied)\b/))) {
    return { strength: "strong", reasons: found("asks you to buy gift cards as a favour", cantTalk && "gives a reason you can't call") };
  }
  const money = has(f, ...SEND_MONEY);
  if (money && role && (cantTalk || secret || f.upiId || (f.urgent && has(f, /\b(new|personal|my other) (number|no)\b/)))) {
    return { strength: "strong", reasons: found("claims to be your boss or someone in charge", "asks for money", cantTalk && "gives a reason you can't call", secret && "tells you to keep it quiet") };
  }
  if (money && cantTalk && (secret || (errand && f.urgent))) return { strength: "strong", reasons: found("asks for an urgent payment", "gives a reason you can't call", secret && "tells you to keep it quiet") };
  // The opening line, before the ask.
  if (errand && !money && (role ? cantTalk || secret : (cantTalk || secret) && has(f, /\b(request|task|favou?r|errand|discreet\w*|confidential\w*)\b/))) {
    return { strength: "weak", reasons: ["claims to be someone in charge and wants a favour before you can call them"] };
  }
  return null;
};

/** "Hi Mum, this is my new number", and accidents, arrests and lost wallets that need money at once. */
const family: Rule = (f) => {
  const relative = has(
    f,
    /\b(mum|mom|mummy|mumma|mama|dad|daddy|papa|pappa|maa|mommy|beta|bhaiya|bhai|didi|uncle|aunty|chacha|mausi|nana|nani|grandma|grandpa)\b/,
    /\b(your|aap ?k[aei]|tumhar[aei]) (son|daughter|brother|sister|father|mother|husband|wife|nephew|grandson|child|beta|bet[ei]|bhai|behen|papa|pati|patni)\b/,
    /(मम्मी|पापा|माँ|मां|बेटा|बेटी|बेटे|भैया|भाई|दीदी|चाचा|अंकल)/,
  );
  const newPhone = has(
    f,
    /\b(new|temporary|different|another|friend'?s|friend s|someone else'?s|colleague'?s|naya|dost ka|dusr[ae]|kisi aur k[ae]) (\w+ )?(number|phone|mobile|sim|no)\b/,
    /\b(phone|mobile|sim)\b.{0,35}\b(broke\w*|fallen|lost|stolen|damaged|dropped|cracked|smashed|repair|dead|fell|kho ga\w*|toot\w*|tut ga\w*|kharab|chori|gir ga\w*|band ho)\b|\b(broke|broken|lost|dropped|cracked|smashed|damaged) (my|mine) ?(phone|mobile|sim|and|,|\.|$)|\bsmashed mine\b|\b(changed|change kar\w*) (my )?number\b/,
    /(नया नंबर|नए नंबर|दोस्त के (फोन|नंबर)|(फोन|मोबाइल).{0,15}(खो|टूट|खराब|चोरी|गिर))/,
  );
  const trouble = has(
    f,
    /\b(accident|hospital\w*|icu|operation|surgery|ambulance|emergency|kidnap\w*|jail|police station|thana|lock ?up|arrest\w*|bail|stranded|stuck (in|at|here)|mugged|robbed|(wallet|purse|bag|cards?) .{0,15}(stolen|lost|chori|kho))\b/,
    /\b(big|serious|deep|in) (trouble|problem)\b|\b(badi )?(musibat|mushkil|pareshani)\b|\bpolice (ne )?pakad\w*/,
    /(एक्सीडेंट|दुर्घटना|अस्पताल|हॉस्पिटल|आईसीयू|ऑपरेशन|इमरजेंसी|पुलिस|थाने|जेल|अपहरण|गिरफ्तार|मुसीबत)/,
  );
  const money = has(f, ...SEND_MONEY);
  const hush = has(f, /\b(don'?t|do not) (tell|inform|call|worry)\b.{0,25}\b(mum|mom|mummy|dad|papa|anyone|family|home|ghar)\b|\b(papa|mummy|ghar|kisi) (ko )?(mein )?(mat|nahi|na) bata\w*/, /(मत|न) बता/);
  const cantTalk = has(f, ...CANT_TALK);
  if (money && has(f, /\b(my|mera) (bank |upi )?(account|app|card|gpay)\b.{0,25}\b(blocked|frozen|locked|not working|down|band)\b/) && has(f, /\b(give|return|pay|send) (it |you |u )?(\w+ )?(back|cash|tonight|tomorrow|later)\b|\bwapas\b/)) {
    return { strength: "weak", reasons: ["says their own account is blocked and asks you to pay for them"] };
  }
  if (!relative && !newPhone) return null;
  if (relative && has(f, /\b(your|aap ?k[aei]|tumhar[aei]) (son|daughter|brother|sister|husband|wife|nephew|grandson|child|beta|bet[ei]|bhai|behen|pati|patni)\b/, /(आपका|आपके|आपकी|तुम्हारा|तुम्हारे) (बेटा|बेटे|बेटी|भाई|पति)/) && trouble && money) {
    return { strength: "strong", reasons: ["says someone in your family is hurt or arrested and asks for money before you can check"] };
  }
  if (newPhone && money && (relative || trouble || f.urgent || f.upiId)) return { strength: "strong", reasons: found("claims to be someone you know, on a number you don't know", "asks for money", trouble && "tells of an emergency") };
  if (relative && trouble && money && (f.upiId || f.mobile || hush || cantTalk)) return { strength: "strong", reasons: found("tells of an emergency and asks for money at once", (f.upiId || f.mobile) && "wants it sent to a number or UPI ID you may not know", (hush || cantTalk) && "gives a reason not to check with anyone") };
  if (relative && trouble && money && f.urgent) return { strength: "weak", reasons: ["tells of an emergency and asks for money at once"] };
  // "Hi Mum, I broke my phone, message me on this number": the opening line. Real relatives write this too.
  const excuse = has(f, /\b(broke\w*|lost|dropped|fallen|damaged|stolen|repair|smashed|cracked|kho ga\w*|toot\w*|kharab)\b/, /(खो|टूट|खराब|चोरी)/) || has(f, /\b(delete|remove|don'?t use)\b.{0,20}\bold (number|one)\b/);
  const onIt = has(f, /\b(new|this|different|temporary|friend\w*'?s?|someone else'?s|naya|ye|is) (old )?(number|one|phone)\b/, /(नया नंबर|इस नंबर|दोस्त के)/);
  if (relative && newPhone && excuse && onIt) {
    return { strength: "weak", reasons: ["claims to be family on a new number, which is how a common money scam starts"] };
  }
  return null;
};

export const RULES: Record<string, Rule> = {
  boss,
  "family-emergency": family,
  "kyc-update": kyc,
  "electricity-bill": electricity,
  parcel,
  "job-task": job,
  loan,
  "upi-refund": upiRefund,
  "prize-refund": prize,
  "digital-arrest": arrest,
  "traffic-challan": challan,
  "govt-scheme": scheme,
  "tower-rent": tower,
};
