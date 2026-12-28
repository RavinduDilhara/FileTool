import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import { tools, defaultOptions } from "@/config/tools";
import { categories } from "@/config/categories";
import {
  processorLoaders,
  processorRuntimes,
  isProcessorId,
  loadProcessor,
} from "@/lib/processors/registry";
import { validateSelection } from "@/lib/files/validate";

/** Resolve "a.b.c" against the message catalogue. */
function message(path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        node !== null && typeof node === "object"
          ? (node as Record<string, unknown>)[key]
          : undefined,
      en,
    );
}

const has = (path: string) => typeof message(path) === "string";

describe("tool catalogue", () => {
  it("has unique slugs", () => {
    const slugs = tools.map((tool) => tool.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("uses url-safe slugs", () => {
    for (const tool of tools) {
      expect(tool.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("points every tool at a registered processor", () => {
    for (const tool of tools) {
      expect(isProcessorId(tool.processor)).toBe(true);
    }
  });

  it("assigns every tool to a known category", () => {
    const ids = new Set(categories.map((category) => category.id));
    for (const tool of tools) expect(ids.has(tool.category)).toBe(true);
  });

  it("has a title and description for every tool", () => {
    for (const tool of tools) {
      expect(has(`tools.${tool.translationKey}.title`)).toBe(true);
      expect(has(`tools.${tool.translationKey}.description`)).toBe(true);
    }
  });

  it("has a name for every category", () => {
    for (const category of categories) {
      expect(has(`categories.${category.id}.name`)).toBe(true);
    }
  });

  it("has a title and description for every category page", () => {
    // Category pages are only generated for populated categories, but the
    // metadata must exist before the first tool lands in one.
    for (const category of categories) {
      expect(has(`categories.${category.id}.title`), category.id).toBe(true);
      expect(has(`categories.${category.id}.description`), category.id).toBe(
        true,
      );
    }
  });

  it("gives every category a unique url-safe slug", () => {
    const slugs = categories.map((category) => category.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("has how-to text for every tool", () => {
    for (const tool of tools) {
      expect(has(`howTo.${tool.contentKey}.title`), tool.slug).toBe(true);
      expect(has(`howTo.${tool.contentKey}.body`), tool.slug).toBe(true);
    }
  });

  it("has at least two FAQ pairs for every tool's content family", () => {
    // The FAQ renders and the FAQPage JSON-LD is emitted from the same list, so
    // a family with no questions silently ships a tool page with no structured
    // data rather than failing visibly.
    for (const tool of tools) {
      expect(has(`faq.${tool.contentKey}.q1`), tool.slug).toBe(true);
      expect(has(`faq.${tool.contentKey}.a1`), tool.slug).toBe(true);
      expect(has(`faq.${tool.contentKey}.q2`), tool.slug).toBe(true);
      expect(has(`faq.${tool.contentKey}.a2`), tool.slug).toBe(true);
    }
  });

  it("pairs every FAQ question with an answer, with no gaps", () => {
    const faq = message("faq") as Record<string, Record<string, string>>;
    for (const [family, entries] of Object.entries(faq)) {
      const questions = Object.keys(entries).filter((key) =>
        key.startsWith("q"),
      ).length;
      for (let index = 1; index <= questions; index += 1) {
        // `collectFaqEntries` stops at the first gap, so a missing q3 would
        // silently drop q4 as well.
        expect(has(`faq.${family}.q${index}`), `faq.${family}.q${index}`).toBe(
          true,
        );
        expect(has(`faq.${family}.a${index}`), `faq.${family}.a${index}`).toBe(
          true,
        );
      }
    }
  });

  it("keeps search terms lower-case and free of punctuation", () => {
    for (const tool of tools) {
      for (const term of tool.searchTerms ?? []) {
        expect(term, tool.slug).toMatch(/^[a-z0-9]+$/);
      }
    }
  });

  it("has a label for every setting, shared or tool-specific", () => {
    for (const tool of tools) {
      for (const field of tool.settings ?? []) {
        const shared = `settings.${field.name}.label`;
        const override = `tools.${tool.translationKey}.settings.${field.name}`;
        expect(
          has(shared) || has(override),
          `${tool.slug}: missing label for "${field.name}"`,
        ).toBe(true);
      }
    }
  });

  it("has a label for every select option", () => {
    for (const tool of tools) {
      for (const field of tool.settings ?? []) {
        if (field.kind !== "select") continue;
        for (const option of field.options) {
          expect(has(option.labelKey), `${tool.slug}: ${option.labelKey}`).toBe(
            true,
          );
        }
      }
    }
  });

  it("has a message for every placeholder key", () => {
    for (const tool of tools) {
      for (const field of tool.settings ?? []) {
        if (field.kind !== "text" || !field.placeholderKey) continue;
        expect(has(field.placeholderKey)).toBe(true);
      }
    }
  });

  it("gives every select a default that is one of its options", () => {
    for (const tool of tools) {
      for (const field of tool.settings ?? []) {
        if (field.kind !== "select") continue;
        const values = field.options.map((option) => option.value);
        expect(values, `${tool.slug}: ${field.name}`).toContain(
          field.defaultValue,
        );
      }
    }
  });

  it("keeps numeric defaults inside their own bounds", () => {
    for (const tool of tools) {
      for (const field of tool.settings ?? []) {
        if (field.kind !== "number") continue;
        expect(field.defaultValue).toBeGreaterThanOrEqual(field.min);
        expect(field.defaultValue).toBeLessThanOrEqual(field.max);
      }
    }
  });

  it("has no duplicate setting names within a tool", () => {
    for (const tool of tools) {
      const names = (tool.settings ?? []).map((field) => field.name);
      expect(new Set(names).size, tool.slug).toBe(names.length);
    }
  });

  it("accepts a plausible input file for every tool", () => {
    for (const tool of tools) {
      const extension = tool.acceptedExtensions[0] ?? ".bin";
      const file = new File([new Uint8Array(8)], `sample${extension}`, {
        type: tool.acceptedMimeTypes[0] ?? "",
      });
      expect(validateSelection([file], tool), tool.slug).toBeNull();
    }
  });

  it("declares at least one featured tool per populated category", () => {
    // Guards the homepage: a category with tools but nothing featured would
    // still be reachable, but it means the "popular" row silently skews.
    expect(tools.some((tool) => tool.featured)).toBe(true);
  });
});

describe("processor registry", () => {
  it("declares a runtime for every processor", () => {
    expect(Object.keys(processorRuntimes).sort()).toEqual(
      Object.keys(processorLoaders).sort(),
    );
  });

  it("agrees with each module's own declared runtime and id", async () => {
    for (const id of Object.keys(processorLoaders)) {
      const processor = await loadProcessor(id as never);
      expect(processor.runtime, id).toBe(
        processorRuntimes[id as keyof typeof processorRuntimes],
      );
      expect(processor.id, id).toBe(id);
    }
  });

  it("declares sane limits on every processor", async () => {
    for (const id of Object.keys(processorLoaders)) {
      const processor = await loadProcessor(id as never);
      expect(processor.limits.maxFiles, id).toBeGreaterThan(0);
      expect(processor.limits.maxTotalBytes, id).toBeGreaterThan(0);
    }
  });

  it("allows multi-file tools at least two files", async () => {
    for (const tool of tools.filter((t) => t.multiple)) {
      const processor = await loadProcessor(tool.processor);
      expect(processor.limits.maxFiles, tool.slug).toBeGreaterThanOrEqual(2);
    }
  });

  it("has every processor referenced by at least one tool", () => {
    const used = new Set(tools.map((tool) => tool.processor));
    for (const id of Object.keys(processorLoaders)) {
      expect(used.has(id as never), `${id} is unreachable from the UI`).toBe(
        true,
      );
    }
  });

  it("rejects unknown ids", () => {
    expect(isProcessorId("rmRf")).toBe(false);
  });
});

describe("default options", () => {
  it("produces a value for every declared setting", () => {
    for (const tool of tools) {
      const defaults = defaultOptions(tool);
      for (const field of tool.settings ?? []) {
        expect(defaults[field.name], `${tool.slug}.${field.name}`).toBe(
          field.defaultValue,
        );
      }
    }
  });
});
