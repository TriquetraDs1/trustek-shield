import type { CompanyNumber } from "./types.ts";

/** Indian company and tax numbers. They carry facts of their own, and a made-up one usually breaks their rules. */

/** GST state codes, and the letters used for the same states in company numbers. */
const STATES: Array<[gst: string, cin: string, name: string]> = [
  ["01", "JK", "Jammu and Kashmir"], ["02", "HP", "Himachal Pradesh"], ["03", "PB", "Punjab"], ["04", "CH", "Chandigarh"], ["05", "UR", "Uttarakhand"],
  ["06", "HR", "Haryana"], ["07", "DL", "Delhi"], ["08", "RJ", "Rajasthan"], ["09", "UP", "Uttar Pradesh"], ["10", "BR", "Bihar"], ["11", "SK", "Sikkim"],
  ["12", "AR", "Arunachal Pradesh"], ["13", "NL", "Nagaland"], ["14", "MN", "Manipur"], ["15", "MZ", "Mizoram"], ["16", "TR", "Tripura"], ["17", "ML", "Meghalaya"],
  ["18", "AS", "Assam"], ["19", "WB", "West Bengal"], ["20", "JH", "Jharkhand"], ["21", "OR", "Odisha"], ["22", "CT", "Chhattisgarh"], ["23", "MP", "Madhya Pradesh"],
  ["24", "GJ", "Gujarat"], ["25", "DD", "Daman and Diu"], ["26", "DN", "Dadra and Nagar Haveli and Daman and Diu"], ["27", "MH", "Maharashtra"], ["28", "AP", "Andhra Pradesh"], ["29", "KA", "Karnataka"],
  ["30", "GA", "Goa"], ["31", "LD", "Lakshadweep"], ["32", "KL", "Kerala"], ["33", "TN", "Tamil Nadu"], ["34", "PY", "Puducherry"], ["35", "AN", "Andaman and Nicobar"],
  ["36", "TG", "Telangana"], ["37", "AP", "Andhra Pradesh"], ["38", "LA", "Ladakh"], ["97", "", "another territory"],
];

/** States the company register has given more than one code. */
const OTHER_LETTERS: Record<string, string> = { TS: "TG", UK: "UR", UT: "UR", CG: "CT", OD: "OR" };

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The last character of a GST number is worked out from the other fourteen. */
export function gstCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = ALPHABET.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return ALPHABET[(36 - (sum % 36)) % 36];
}

/** Printed in forms and guides to show what a GST number looks like. */
const SAMPLE_GST = /^\d{2}(AAAAA|ABCDE|XXXXX)/;

/** GST and company numbers a site gives for itself. Numbers without "GST" next to them could be anything. */
export function companyNumbers(text: string, now: Date): CompanyNumber[] {
  const found = new Map<string, CompanyNumber>();
  for (const match of text.matchAll(/\bGST[^\d]{0,40}(\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3})\b/gi)) {
    const value = match[1].toUpperCase();
    if (SAMPLE_GST.test(value)) continue;
    const state = STATES.find(([code]) => code === value.slice(0, 2))?.[2];
    const valid = Boolean(state) && gstCheckDigit(value.slice(0, 14)) === value[14];
    found.set(value, { kind: "GST", value, valid, says: valid ? `Registered in ${state}` : null });
  }
  for (const match of text.matchAll(/\b([LU]\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})\b/g)) {
    const letters = OTHER_LETTERS[match[2]] ?? match[2];
    const state = STATES.find(([, code]) => code === letters)?.[2];
    const year = Number(match[3]);
    const valid = year >= 1850 && year <= now.getUTCFullYear();
    found.set(match[0], { kind: "CIN", value: match[0], valid, says: valid ? `Registered${state ? ` in ${state}` : ""} in ${year}` : null });
  }
  return [...found.values()].slice(0, 4);
}
