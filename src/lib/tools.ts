import type { LucideIcon } from "lucide-react";
import { Globe, Newspaper, Star } from "lucide-react";

export interface Tool {
  slug: string;
  title: string;
  description: string;
  icon: LucideIcon;
  color: string;
  inputLabel: string;
  inputPlaceholder: string;
  /** "url" renders a single-line URL field, "text" renders a textarea. */
  inputType: "url" | "text";
}

export const tools: Tool[] = [
  {
    slug: "fake-news",
    title: "Fake News Detection",
    description: "Analyze news articles for authenticity and credibility",
    icon: Newspaper,
    color: "text-primary",
    inputLabel: "Article link or text",
    inputPlaceholder: "Paste a news article or its link...",
    inputType: "text",
  },
  {
    slug: "website-scanner",
    title: "Website Scanner",
    description: "Verify website legitimacy and security",
    icon: Globe,
    color: "text-accent",
    inputLabel: "Website address",
    inputPlaceholder: "https://example.com",
    inputType: "url",
  },
  {
    slug: "review-analyzer",
    title: "Review Analyzer",
    description: "Identify fake reviews and suspicious ratings",
    icon: Star,
    color: "text-secondary",
    inputLabel: "Review text",
    inputPlaceholder: "Paste one or more reviews...",
    inputType: "text",
  },
];

export const getTool = (slug: string | undefined) => tools.find((tool) => tool.slug === slug);
