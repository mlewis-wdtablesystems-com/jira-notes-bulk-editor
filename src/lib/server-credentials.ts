import type { JiraAuth } from "@/lib/jira";
import { DEFAULT_SITE, normalizeSite } from "@/lib/notes";

export function serverCredentials(): JiraAuth | null {
  const email = process.env.JIRA_EMAIL?.trim() ?? "";
  const token = process.env.JIRA_API_TOKEN?.trim() ?? "";
  if (!email.includes("@") || token.length < 8) return null;
  const site = normalizeSite(process.env.JIRA_SITE?.trim() || DEFAULT_SITE);
  return { site, email, token };
}
