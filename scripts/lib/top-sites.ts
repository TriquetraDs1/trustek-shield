/** Chrome's list of the million most visited sites (CrUX), as origins: https://www.example.com. */
import { gunzipSync } from "node:zlib";

export const TOP_SITES = "https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/global/current.csv.gz";

export const topSites = (file: Uint8Array): string[] => new TextDecoder().decode(gunzipSync(file)).split(/\r?\n/).slice(1).map((line) => line.split(",")[0]).filter((site) => site.startsWith("http"));
