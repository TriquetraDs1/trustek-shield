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

const kyc: Rule = (f) => {
  const account = has(
    f,
    /\b(kyc|pan|aadhaa?r|adhaa?r|account|a\/c|khata|khaata|(debit|credit|atm|bank|sim) ?card|atm|sim|net ?banking|wallet|fastag|yono|bank manager|bank)\b/,
    /(केवाईसी|पैन|आधार|खाता|खाते|एटीएम|कार्ड|सिम|बैंक)/,
  );
  if (has(f, /\b(voter ?id|aadhaa?r|pan card|ration card)\b/) && has(f, /\bscan\b.{0,15}\bqr\b/, /\b(download|install)\b.{0,45}\bapp\b/) && has(f, /\b(activate|update|verify)\b/) && !f.realLinks.length) {
    return { strength: "weak", reasons: ["wants you to scan a code or install an app to update an ID card"] };
  }
  if (!account || has(f, /\b(electricity|bijli|meter|gas (supply|connection)|parcel|courier)\b/, /(बिजली|मीटर|पार्सल|कूरियर)/)) return null;
  const threat = has(
    f,
    /\b(blocked?|suspend\w*|de-?activat\w*|clos(e|ed)|fr(ee|o)ze(n)?|reject\w*|expir\w*|incomplete|limited|restricted|blacklisted|will stop|not (submitted|updated|verified|linked)|could not verify|pending|un(usual|authori[sz]ed|known) (sign ?in|log ?in|activity|transaction|access)|suspicious (sign ?in|log ?in|activity|transaction))\b/,
    /\b(band|block|freeze|suspend|expire)\b.{0,15}\b(ho|kar)\b|\b(link|update|complete|poora) nahi\b/,
    /(बंद|ब्लॉक|फ्रीज|निलंबित|समाप्त|अपडेट नहीं|लिंक न)/,
  );
  const poses = has(f, /\bbank manager\b|\b(head office|customer care|bank) se bol\b|\bspeak(ing)? (to|with|from).{0,15}\bbank\b/);
  const how = asks(f);
  const details = has(f, /\b(update|verify|confirm)\b.{0,30}\b(bank details|kyc|pan|aadhaa?r)\b|\b(bank details|kyc|pan( card)?|aadhaa?r)\b.{0,20}\b(update|verify|link)\b/);
  if (!threat && details && f.unknownLinks.length) return { strength: "strong", reasons: ["wants you to \"update\" your bank or ID details", ...how] };
  if (!threat && !(poses && f.asksSecret)) return null;
  // Refund and prize stories also mention accounts; they have their own rules.
  if (how.length) return { strength: "strong", reasons: found(threat ? "says your account, card or SIM will be blocked or has a KYC problem" : "claims to call from your bank", ...how) };
  const toUpdate = /\b(kyc|pan|aadhaa?r)\b/.test(f.words) && !f.realLinks.length;
  if (toUpdate && (CALL_NOW.test(f.words) || /\b(link|click)\b/.test(f.words)) && /\b(closed|blocked|suspended|deactivated)\b/.test(f.words) && !has(f, /\bbranch\b/)) {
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

const job: Rule = (f) => {
  const work = has(
    f,
    /\b(part[- ]?time|full[- ]?time|work(ing)? from home|wfh|home[- ]based|jobs?|hiring|recruit\w*|vacanc\w*|resume|offer letter|joining|selected in|ground staff|data entry|captcha|online assistants?|interview|visa and stay)\b/,
    /\b(ghar baithe|ghar se|kaam|naukri|selection ho|packing ka)\b/,
    /(घर बैठे|नौकरी|भर्ती|काम|जॉइनिंग|पार्ट टाइम|जॉब)/,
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
    /(रोज|प्रतिदिन|हर दिन).{0,25}\d{3}|\d{3}.{0,15}(रोज|प्रतिदिन|हर दिन)/,
  );
  const upfront = has(
    f,
    /\b(registration|reg\.?|security|activation|form|training|laptop|processing|uniform|kit|id card|joining|visa|seat|refundable)\b.{0,40}\b(fees?|charges?|deposit|jama|advance|(rs\.?|₹) ?\d)/,
    /\b(pay|deposit|transfer|send|bhej\w*)\b.{0,25}(\brs\.?|₹|\binr|\d{3}).{0,60}\b(registration|security|seat|training|laptop|uniform|joining|kit|visa|advance|company account|verification)\b/,
    /\b\d{3,5}\b.{0,25}\b(activation|registration|form fees?|charge)\b/,
    /\b(withdraw|unlock)\b.{0,60}\bdeposit/,
    /(फीस|शुल्क|रजिस्ट्रेशन|पंजीकरण).{0,25}(\d|जमा|भेज)|\d.{0,15}(शुल्क|फीस).{0,15}(जमा|भेज|दें)/,
  );
  const contact = f.chatLink || f.mobile || f.foreignNumber || f.unknownLinks.length > 0 || has(f, /\b(telegram|whats ?app|msg karo|reply yes)\b/, /(टेलीग्राम|व्हाट्सएप)/);
  if (upfront) return { strength: "strong", reasons: ["asks you to pay before you start work"] };
  if (clicks && (quickPay || f.money || has(f, /\b(get paid|paid per|salary|earn)\b/))) return { strength: "strong", reasons: ["offers money for liking, rating or following things online"] };
  if (quickPay && contact) return { strength: "strong", reasons: found("promises easy daily money", f.foreignNumber ? "contacts you from a foreign number" : "moves you to WhatsApp, Telegram or a personal number") };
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
  if (refund && has(f, /\b(failed|pending|on hold|tap|claim|approved|waiting)\b/, /(तैयार|क्लिक)/) && (f.unknownLinks.length || (f.upiId && f.tapsLink) || f.asksSecret)) {
    return { strength: "strong", reasons: ["offers a refund you have to claim", ...asks(f)] };
  }
  return null;
};

/** Shop loyalty offers: points or money off once you spend an amount, "300 bonus points on Rs 1500 shopping". Fake rewards ask for no purchase. */
const SPEND_FIRST = /\b(on|above|over|min(imum)?|worth)( of)? (rs\.?|inr|₹) ?\d[\d,]*(\/-)? (bill|shopping|purchase|spend|order)\b/;

const prize: Rule = (f) => {
  const bait = has(f, /\b(you('ve| have)? won|jeet\w* (chuke|gaye|liya|h(ai|o))|lottery jeet\w*|winner|lottery|lucky draw|jackpot|prize|kbc|free (iphone|gift|recharge))\b/, /(इनाम|लॉटरी|जीत (गए|चुके|लिए))/);
  const offer = has(f, /\b(cashback|reward points?|gift (card|voucher|hamper)|bonus)\b/, /(कैशबैक)/);
  const claim = has(f, /\b(claim|redeem|collect|expire\w*|click|share|enter)\b/, /(क्लिक|पाने|दावा)/);
  const how = asks(f);
  const shopOffer = SPEND_FIRST.test(f.words) && !f.asksSecret && !f.upiId && !f.mobile && !f.foreignNumber && !f.chatLink && !f.apk && !f.remoteApp;
  if (bait && (claim || how.length || has(f, FEE))) return { strength: "strong", reasons: ["says you won something you never entered", ...how] };
  if (offer && claim && how.length && !shopOffer) return { strength: "strong", reasons: ["offers rewards you have to claim", ...how] };
  return null;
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
  return null;
};

export const RULES: Record<string, Rule> = {
  "kyc-update": kyc,
  "electricity-bill": electricity,
  parcel,
  "job-task": job,
  "upi-refund": upiRefund,
  "prize-refund": prize,
  "digital-arrest": arrest,
  "traffic-challan": challan,
};
