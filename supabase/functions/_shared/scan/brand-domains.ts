/**
 * More addresses the brands in brands.ts really own, mostly country endings that lead to their main site.
 *
 * Checked 24 Dec 2026: each one's name servers are the brand's own (a7.dns.fedex.com), and those
 * servers answered for it when asked directly. The second step matters: anyone can claim to use FedEx's
 * name servers, but only FedEx can make them answer. Don't add an address because it redirects to
 * the brand, since scam sites do that too.
 *
 * LinkedIn's use outside name servers. Theirs were confirmed by valid certificates issued to
 * "LinkedIn Corporation", a name the certificate company has to check.
 */
export const OWNED_DOMAINS: Record<string, string[]> = {
  "Google": (
    "google.as google.cn google.co google.co.at google.co.ck google.eu google.hk google.id google.in google.jp google.mp google.my google.net google.org " +
    "google.pk google.sg google.us google.vn"
  ).split(" "),
  "Apple": (
    "apple.ae apple.asia apple.at apple.be apple.bg apple.ca apple.ch apple.cn apple.co.in apple.co.jp apple.co.ke apple.co.nz apple.co.th apple.co.uk " +
    "apple.com.au apple.com.br apple.com.kw apple.com.mx apple.com.my apple.com.om apple.com.sg apple.com.tr apple.com.tw apple.com.vn apple.cz apple.de " +
    "apple.dk apple.ee apple.es apple.eu apple.fi apple.fr apple.hr apple.hu apple.id apple.ie apple.in apple.it apple.jp apple.lk apple.lt apple.lv " +
    "apple.mt apple.my apple.net apple.nl apple.no apple.pk apple.pl apple.pt apple.ro apple.ru apple.se apple.sg apple.si apple.sk apple.uk apple.us " +
    "apple.vn"
  ).split(" "),
  "iCloud": (
    "icloud.ch icloud.com.cn icloud.de icloud.ee icloud.es icloud.eu icloud.fi icloud.fr icloud.hu icloud.id icloud.ie icloud.jp icloud.lv icloud.net " +
    "icloud.nl icloud.org icloud.pt icloud.ro icloud.se icloud.si icloud.sk icloud.us icloud.vn"
  ).split(" "),
  "Facebook": (
    "facebook.asia facebook.at facebook.be facebook.ca facebook.ch facebook.cn facebook.co facebook.co.at facebook.co.id facebook.co.jp facebook.co.nz " +
    "facebook.co.za facebook.com.au facebook.com.br facebook.com.mx facebook.com.ph facebook.com.tw facebook.de facebook.dk facebook.ee facebook.es " +
    "facebook.eu facebook.fi facebook.fr facebook.gr facebook.hk facebook.hr facebook.hu facebook.id facebook.ie facebook.in facebook.it facebook.jp " +
    "facebook.lu facebook.lv facebook.net facebook.nl facebook.no facebook.org facebook.pl facebook.se facebook.us facebook.vn"
  ).split(" "),
  "LinkedIn": (
    "linkedin.at linkedin.be linkedin.ca linkedin.ch linkedin.cn linkedin.co linkedin.co.nz linkedin.co.uk linkedin.com.ar linkedin.com.au linkedin.com.br linkedin.com.hk " +
    "linkedin.com.mx linkedin.cz linkedin.de linkedin.dev linkedin.dk linkedin.es linkedin.fi linkedin.fr linkedin.hk linkedin.in linkedin.it linkedin.jp linkedin.la linkedin.nl linkedin.no linkedin.pk linkedin.pt linkedin.us linkedin-ei.com"
  ).split(" "),
  "FedEx": (
    "fedex.com.mt fedexalertline.com " +
    "fedex.ae fedex.as fedex.asia fedex.at fedex.be fedex.bg fedex.ca fedex.ch fedex.co fedex.co.at fedex.co.ck fedex.co.id fedex.co.il fedex.co.in " +
    "fedex.co.jp fedex.co.nz fedex.co.th fedex.co.uk fedex.com.au fedex.com.bd fedex.com.bn fedex.com.br fedex.com.cn fedex.com.hk fedex.com.kw " +
    "fedex.com.my fedex.com.ng fedex.com.om fedex.com.ph fedex.com.pk fedex.com.sg fedex.com.tw fedex.com.vn fedex.de fedex.dk fedex.eu fedex.fr fedex.gr " +
    "fedex.hk fedex.hu fedex.ie fedex.in fedex.it fedex.jp fedex.lk fedex.lt fedex.lu fedex.lv fedex.mp fedex.mt fedex.my fedex.net fedex.nl fedex.org " +
    "fedex.pk fedex.pl fedex.pt fedex.ro fedex.ru fedex.se fedex.sg fedex.si fedex.us fedex.vn fedexcares.ca"
  ).split(" "),
  "UPS": (
    "ups.ca"
  ).split(" "),
  "PNC Bank": (
    "pnc.ca pnc.co pnc.eu pnc.org"
  ).split(" "),
  "Comcast": (
    "comcast.org"
  ).split(" "),
  "Xfinity": (
    "xfinity.eu xfinity.net xfinity.us"
  ).split(" "),
  "Meta Verified": (
    "metaverified.com.br"
  ).split(" "),
  "Meta Business": (
    "metabusiness.de"
  ).split(" "),
  "ICICI Bank": (
    "icici.co"
  ).split(" "),
};
