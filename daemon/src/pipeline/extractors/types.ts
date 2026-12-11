export interface ExtractionResult {
  title: string | null;
  markdown: string | null;
  rawHtml: string | null;
  author: string | null;
  publishedAt: string | null; // ISO-8601 or null
  wordCount: number | null;
  language: string | null;
  /** Site metadata or GitHub repo description, when the source provides one. */
  description?: string | null;
  tags?: string[];
}
