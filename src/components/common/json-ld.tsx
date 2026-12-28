import { serializeLd } from "@/lib/seo/structured-data";

/**
 * Renders schema.org JSON-LD. Server Component, so structured data costs no
 * client JavaScript. `null` entries are dropped, which lets callers pass the
 * result of a builder that declines to emit (an empty FAQ, a single crumb)
 * without a conditional at every call site.
 */
export function JsonLd({
  data,
}: {
  data: (Record<string, unknown> | null)[] | Record<string, unknown>;
}) {
  const blocks = (Array.isArray(data) ? data : [data]).filter(
    (entry): entry is Record<string, unknown> => entry !== null,
  );
  if (blocks.length === 0) return null;

  return (
    <>
      {blocks.map((block, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeLd(block) }}
        />
      ))}
    </>
  );
}
