import { Router } from "express";

const languages = ["fr", "en", "ar"] as const;
const documentNames = ["privacy-policy", "terms-of-service"] as const;
type Language = typeof languages[number];
type DocumentName = typeof documentNames[number];
export type LegalDocuments = Partial<Record<DocumentName, Partial<Record<Language, readonly string[]>>>>;

export function createLegalRouter(documents: LegalDocuments) {
  const router = Router();

  for (const name of documentNames) {
    router.get(`/${name}`, (req, res) => {
      const language = languages.find(value => value === (req.query.lang ?? "fr"));
      if (!language) {
        res.status(400).json({ error: "Invalid legal document language" });
        return;
      }

      const paragraphs = documents[name]?.[language];
      if (!paragraphs?.length) {
        res.set("Cache-Control", "no-store").status(503).json({ error: "Legal document unavailable" });
        return;
      }

      res.set("Content-Language", language).json({ paragraphs });
    });
  }

  return router;
}
