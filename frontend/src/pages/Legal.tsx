import { useCallback } from "react";
import { Badge, Card, Heading, Notice } from "../components/ui";
import { useRequest } from "../hooks/useRequest";
import type { Language, Messages } from "../locales";
import { getLegalDocument } from "../services/api";

export function Legal({ kind, language, copy }: { kind: "privacy" | "terms"; language: Language; copy: Messages }) {
  const document = useRequest(useCallback(
    signal => getLegalDocument(kind, language, signal),
    [kind, language],
  ));

  return (
    <article className="mx-auto max-w-3xl">
      <Card>
        <Heading>{copy[kind]}</Heading>
        <Badge>{copy.draft}</Badge>
        {document.status === "loading" && <Notice>{copy.loading}</Notice>}
        {document.status === "error" && <Notice error>{copy.loadError}</Notice>}
        {document.status === "ready" && (
          document.data.length
            ? document.data.map((paragraph, index) => (
              <p key={index} className="max-w-prose break-words text-body text-ink">{paragraph}</p>
            ))
            : <Notice>{copy.empty}</Notice>
        )}
      </Card>
    </article>
  );
}
