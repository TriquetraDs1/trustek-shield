/**
 * Where a headline happens. "Man duped of ₹6 lakh" is in the news from a different city every day, so two
 * headlines that name different places are rarely the same story. English and Hindi names of Indian states and
 * the cities that turn up most, and countries. A place that isn't here is simply not compared.
 */
const REGIONS: Record<string, string> = {
  "Delhi": "new delhi|dwarka|rohini|दिल्ली",
  "Haryana": "गुरुग्राम=gurugram|gurgaon|faridabad=फरीदाबाद|panipat=पानीपत|ambala=अंबाला|hisar=हिसार|rohtak=रोहतक|karnal=करनाल|sonipat=सोनीपत|panchkula=पंचकूला|हरियाणा",
  "Uttar Pradesh": "noida=नोएडा|ghaziabad=गाजियाबाद|lucknow=लखनऊ|kanpur=कानपुर|varanasi=वाराणसी=kashi|agra=आगरा|meerut=मेरठ|prayagraj=प्रयागराज|gorakhpur=गोरखपुर|bareilly=बरेली|aligarh=अलीगढ़|muzaffarnagar=मुजफ्फरनगर|ayodhya=अयोध्या|moradabad=मुरादाबाद|यूपी|उत्तर प्रदेश",
  "Punjab": "ludhiana=लुधियाना|amritsar=अमृतसर|jalandhar=जालंधर|patiala=पटियाला|mohali=मोहाली|bathinda=बठिंडा|पंजाब",
  "Chandigarh": "चंडीगढ़",
  "Rajasthan": "jaipur=जयपुर|jodhpur=जोधपुर|udaipur=उदयपुर|kota=कोटा|ajmer=अजमेर|bikaner=बीकानेर|राजस्थान",
  "Madhya Pradesh": "bhopal=भोपाल|indore=इंदौर|gwalior=ग्वालियर|jabalpur=जबलपुर|ujjain=उज्जैन|मध्य प्रदेश",
  "Chhattisgarh": "raipur=रायपुर|bilaspur=बिलासपुर|bastar=बस्तर|छत्तीसगढ़",
  "Bihar": "patna=पटना|gaya=गया जी|muzaffarpur=मुजफ्फरपुर|bhagalpur=भागलपुर|बिहार",
  "Jharkhand": "ranchi=रांची|jamshedpur=जमशेदपुर|dhanbad=धनबाद|झारखंड",
  "Uttarakhand": "dehradun=देहरादून|haridwar=हरिद्वार|nainital=नैनीताल|rishikesh=ऋषिकेश|उत्तराखंड",
  "Himachal": "shimla=शिमला|manali=मनाली|dharamshala=धर्मशाला|हिमाचल",
  "Jammu and Kashmir": "kashmir=कश्मीर|srinagar=श्रीनगर|jammu=जम्मू|pahalgam=पहलगाम|j&k",
  "Ladakh": "leh|kargil|लद्दाख",
  "Maharashtra": "mumbai=मुंबई|pune=पुणे|nagpur=नागपुर|nashik=नासिक|thane=ठाणे|navi mumbai|nanded|kolhapur|palghar|bhiwandi|महाराष्ट्र",
  "Gujarat": "ahmedabad=अहमदाबाद|surat=सूरत|vadodara=वडोदरा|rajkot=राजकोट|gandhinagar|गुजरात",
  "Goa": "panaji|गोवा",
  "Karnataka": "bengaluru=बेंगलुरु=bangalore|mysuru=mysore|mangaluru|hubballi|belagavi|kalaburagi|davangere|कर्नाटक",
  "Kerala": "keralam|kochi|thiruvananthapuram|kozhikode|thrissur|wayanad|sabarimala|kollam|केरल",
  "Tamil Nadu": "chennai=चेन्नई|coimbatore|madurai|tiruchi|salem|tiruppur=tirupur|तमिलनाडु",
  "Telangana": "hyderabad=हैदराबाद|warangal|cyberabad|malkajgiri|तेलंगाना",
  "Andhra": "vijayawada|visakhapatnam=vizag|tirupati|guntur|amaravati|आंध्र",
  "Bengal": "kolkata=कोलकाता|howrah|asansol|siliguri|nadia|बंगाल",
  "Odisha": "bhubaneswar|cuttack|puri|rourkela|ओडिशा",
  "Assam": "guwahati=गुवाहाटी|dibrugarh|silchar|dhubri|असम",
  "Manipur": "imphal|मणिपुर", "Meghalaya": "shillong|मेघालय", "Tripura": "agartala", "Nagaland": "kohima", "Mizoram": "aizawl", "Arunachal": "itanagar", "Sikkim": "gangtok",
  "Pakistan": "karachi|lahore|islamabad|पाकिस्तान", "Bangladesh": "dhaka|बांग्लादेश", "Nepal": "kathmandu|नेपाल", "Sri Lanka": "colombo", "China": "beijing|चीन", "Japan": "tokyo", "Canada": "toronto|vancouver|montreal|ottawa",
  "UK": "britain|london|england|scotland|wales", "Australia": "sydney|melbourne", "Russia": "moscow|रूस", "Ukraine": "kyiv|यूक्रेन", "Israel": "gaza|इजरायल", "Iran": "tehran|ईरान", "Yemen": "", "Nigeria": "", "France": "paris", "Germany": "berlin", "Spain": "madrid",
  "US": "america|new york|california|texas|washington|अमेरिका", "Dubai": "uae|abu dhabi", "Mexico": "", "Brazil": "", "Turkey": "",
};

const PLACES = new Map<string, { region: string; city: string | null }>();
for (const [region, names] of Object.entries(REGIONS)) {
  PLACES.set(region.toLowerCase(), { region, city: null });
  for (const entry of names.split("|").filter(Boolean)) {
    const spellings = entry.split("=");
    // Hindi names on their own are the state's; the rest are cities, with their other spellings after "=".
    const city = spellings.length === 1 && /[\u0900-\u097F]/.test(entry) ? null : spellings[0];
    for (const spelling of spellings) PLACES.set(spelling, { region, city });
  }
}
const NAME = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${[...PLACES.keys()].sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\p{M}\\p{N}])`, "gu");

/** Whether both texts name places and none of them can be the same one. A city fits its own state, not another city in it. */
export function differentPlaces(a: string, b: string): boolean {
  const [x, y] = [a, b].map((text) => [...text.normalize("NFC").toLowerCase().matchAll(NAME)].map((m) => PLACES.get(m[1])!));
  return x.length > 0 && y.length > 0 && !x.some((p) => y.some((q) => p.region === q.region && (!p.city || !q.city || p.city === q.city)));
}
