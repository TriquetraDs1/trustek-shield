import type { LucideIcon } from "lucide-react";
import { Globe, MessageSquareWarning, Newspaper, Star } from "lucide-react";

export interface Tool {
  slug: string;
  title: string;
  description: string;
  icon: LucideIcon;
  color: string;
  /** What the check will look at, shown on the landing page. */
  checks: string;
  inputLabel: string;
  inputPlaceholder: string;
  /** Whether the tool works yet. */
  status: "beta" | "in_development";
  /** "url" renders a single-line URL field, "text" renders a textarea. */
  inputType: "url" | "text";
}

export const tools: Tool[] = [
  {
    slug: "message-check",
    status: "beta",
    title: "Message check",
    description: "Check an SMS, WhatsApp message, email, phone number or UPI ID.",
    icon: MessageSquareWarning,
    color: "text-primary",
    checks:
      "Paste a message or a screenshot. It spots fake KYC, electricity, parcel, job and 'digital arrest' scams, checks every link, phone number and UPI ID inside, and tells you who really sent an email.",
    inputLabel: "Message",
    inputPlaceholder: "Paste the message...",
    inputType: "text",
  },
  {
    slug: "fake-news",
    status: "beta",
    title: "News check",
    description: "See whether a news story holds up before you share it.",
    icon: Newspaper,
    color: "text-primary",
    checks:
      "Paste an article or its link. It looks up the outlet's track record, whether fact-checkers have covered the claim, and whether other outlets report the same story.",
    inputLabel: "Article link or text",
    inputPlaceholder: "Paste a news article or its link...",
    inputType: "text",
  },
  {
    slug: "website-scanner",
    status: "beta",
    title: "Website check",
    description: "Check a link before you log in or pay.",
    icon: Globe,
    color: "text-primary",
    checks:
      "Paste a link. It checks the domain's age, its certificate, lookalike spellings of well-known brands, and known phishing and malware lists.",
    inputLabel: "Website address",
    inputPlaceholder: "https://example.com",
    inputType: "url",
  },
  {
    slug: "review-analyzer",
    status: "beta",
    title: "Review check",
    description: "Spot reviews that were written to mislead.",
    icon: Star,
    color: "text-primary",
    checks:
      "Paste or screenshot a batch of reviews. It flags copied wording, bursts of 5-star reviews, free-product and paid reviews, and gives a rating without the suspicious ones.",
    inputLabel: "Review text",
    inputPlaceholder: "Paste one or more reviews...",
    inputType: "text",
  },
];

export const getTool = (slug: string | undefined) => tools.find((tool) => tool.slug === slug);
