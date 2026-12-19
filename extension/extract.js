// Runs in the product page when the user clicks the extension. Reads only what the page already shows.
// Returns structured reviews for Amazon, and the visible review text for other sites (parsed on the server).
(() => {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const iso = (y, m, d) => (y > 1990 && m && d ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null);
  function parseDate(text) {
    const v = (text || "").toLowerCase().replace(/,/g, " ");
    let m = v.match(/(\d{1,2}) ([a-z]{3})[a-z]* (\d{4})/);
    if (m && MONTHS[m[2]]) return iso(+m[3], MONTHS[m[2]], +m[1]);
    m = v.match(/([a-z]{3})[a-z]* (\d{1,2}) +(\d{4})/);
    if (m && MONTHS[m[1]]) return iso(+m[3], MONTHS[m[1]], +m[2]);
    return null;
  }
  const text = (el) => (el ? el.innerText.replace(/\s+/g, " ").trim() : "");

  const amazon = [...document.querySelectorAll('[data-hook="review"]')];
  if (/(^|\.)amazon\./.test(location.hostname) && amazon.length) {
    const reviews = amazon.slice(0, 500).map((el) => {
      const starText = text(el.querySelector('[data-hook="review-star-rating"], [data-hook="cmps-review-star-rating"], .review-rating'));
      const stars = Number((starText.match(/(\d(?:\.\d)?) out of 5/) || [])[1]) || null;
      const titleEl = el.querySelector('[data-hook="review-title"]');
      const title = titleEl ? [...titleEl.querySelectorAll("span")].map(text).filter((t) => t && !/out of 5/.test(t)).pop() || null : null;
      const all = text(el);
      const helpful = text(el.querySelector('[data-hook="helpful-vote-statement"]'));
      return {
        text: text(el.querySelector('[data-hook="review-body"]')),
        title,
        stars: stars ? Math.round(stars) : null,
        date: parseDate(text(el.querySelector('[data-hook="review-date"]')).replace(/^.* on /, "")),
        verified: Boolean(el.querySelector('[data-hook="avp-badge"], [data-hook="avp-badge-linkless"]')) || /Verified Purchase/.test(all),
        freeProduct: /Vine Customer Review of Free Product/i.test(all),
        helpfulVotes: helpful ? (/^one/i.test(helpful) ? 1 : Number((helpful.match(/[\d,]+/) || ["0"])[0].replace(/,/g, ""))) : null,
      };
    }).filter((r) => r.text);
    return { platform: "amazon", pageUrl: location.href, productTitle: text(document.querySelector("#productTitle")) || document.title, reviews };
  }

  // Flipkart and others: send the visible text of the page's review area; the server recognises the layout.
  const selection = String(window.getSelection() || "").trim();
  const reviewArea = [...document.querySelectorAll("div, section")]
    .filter((el) => /certified buyer|verified (purchase|buyer)|ratings? (&|and) reviews/i.test(el.innerText || ""))
    .sort((a, b) => (a.innerText || "").length - (b.innerText || "").length)
    .find((el) => (el.innerText.match(/certified buyer|verified/gi) || []).length >= 3);
  const pageText = selection.length > 200 ? selection : (reviewArea || document.body).innerText;
  const productTitle = text(document.querySelector("h1")) || document.title;
  return { platform: location.hostname, pageUrl: location.href, productTitle, text: pageText.slice(0, 200000) };
})();
