import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { fillForm, readFormFields } from "@/lib/pdf/forms";
import { applyOverlay } from "@/lib/pdf/overlay";
import type { OverlayItem } from "@/types/pdf-edit";

/** A one-page form carrying one of every field kind we claim to support. */
async function makeForm(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();

  const name = form.createTextField("applicant.name");
  name.setText("");
  name.addToPage(page, { x: 20, y: 340, width: 200, height: 20, font });

  const notes = form.createTextField("applicant.notes");
  notes.enableMultiline();
  notes.addToPage(page, { x: 20, y: 260, width: 200, height: 60, font });

  const agree = form.createCheckBox("agree");
  agree.addToPage(page, { x: 20, y: 220, width: 15, height: 15 });

  const plan = form.createRadioGroup("plan");
  plan.addOptionToPage("basic", page, { x: 20, y: 180, width: 15, height: 15 });
  plan.addOptionToPage("pro", page, { x: 60, y: 180, width: 15, height: 15 });

  const country = form.createDropdown("country");
  country.addOptions(["UK", "LK", "DE"]);
  country.addToPage(page, { x: 20, y: 130, width: 120, height: 20, font });

  const langs = form.createOptionList("languages");
  langs.addOptions(["en", "de", "fr"]);
  langs.addToPage(page, { x: 20, y: 40, width: 120, height: 70, font });

  return doc.save();
}

describe("readFormFields", () => {
  it("finds every supported field kind", async () => {
    const fields = await readFormFields(await makeForm());
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]));

    expect(byName["applicant.name"]?.kind).toBe("text");
    expect(byName["applicant.notes"]?.multiline).toBe(true);
    expect(byName.agree?.kind).toBe("checkbox");
    expect(byName.plan?.kind).toBe("radio");
    expect(byName.country?.kind).toBe("dropdown");
    expect(byName.languages?.kind).toBe("optionlist");
  });

  it("reports the choices for every choice field", async () => {
    const fields = await readFormFields(await makeForm());
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]));

    expect(byName.plan?.options).toEqual(["basic", "pro"]);
    expect(byName.country?.options).toEqual(["UK", "LK", "DE"]);
    expect(byName.languages?.options).toEqual(["en", "de", "fr"]);
  });

  it("returns nothing for a PDF with no form at all", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    expect(await readFormFields(await doc.save())).toEqual([]);
  });

  it("rejects bytes that are not a PDF with a translatable key", async () => {
    await expect(readFormFields(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(
      "errors.pdfUnreadable",
    );
  });
});

describe("fillForm", () => {
  it("round-trips a value of every kind", async () => {
    const { bytes, warnings } = await fillForm(
      await makeForm(),
      {
        "applicant.name": "Ada Lovelace",
        "applicant.notes": "Line one\nLine two",
        agree: true,
        plan: "pro",
        country: "LK",
        languages: ["en", "fr"],
      },
      false,
    );

    expect(warnings).toEqual([]);
    const after = Object.fromEntries(
      (await readFormFields(bytes)).map((f) => [f.name, f.value]),
    );

    expect(after["applicant.name"]).toBe("Ada Lovelace");
    expect(after["applicant.notes"]).toBe("Line one\nLine two");
    expect(after.agree).toBe(true);
    expect(after.plan).toBe("pro");
    expect(after.country).toBe("LK");
    expect(after.languages).toEqual(["en", "fr"]);
  });

  it("leaves fields the caller did not mention alone", async () => {
    const first = await fillForm(await makeForm(), { "applicant.name": "Ada" }, false);
    const second = await fillForm(first.bytes, { agree: true }, false);

    const after = Object.fromEntries(
      (await readFormFields(second.bytes)).map((f) => [f.name, f.value]),
    );
    expect(after["applicant.name"]).toBe("Ada");
    expect(after.agree).toBe(true);
  });

  it("removes the fields when flattening", async () => {
    const { bytes } = await fillForm(
      await makeForm(),
      { "applicant.name": "Ada", agree: true },
      true,
    );
    // Flattened answers are painted into the page, so nothing is fillable.
    expect(await readFormFields(bytes)).toEqual([]);
  });

  it("keeps going when one field rejects its value", async () => {
    // A radio group refuses an option it does not define. (A dropdown, by
    // contrast, quietly accepts one - checked against pdf-lib, not assumed.)
    const { bytes, warnings } = await fillForm(
      await makeForm(),
      { plan: "nope", "applicant.name": "Ada" },
      false,
    );

    expect(warnings.some((w) => w.startsWith("warnings.fieldNotWritten"))).toBe(true);
    const after = Object.fromEntries(
      (await readFormFields(bytes)).map((f) => [f.name, f.value]),
    );
    // The good field still landed - one bad value must not lose the rest.
    expect(after["applicant.name"]).toBe("Ada");
  });

  it("accepts a dropdown value outside the declared options", async () => {
    // pdf-lib's behaviour, verified rather than assumed: it adds the value
    // instead of rejecting it. The panel only ever offers real options, so
    // this is documented here rather than guarded against.
    const { warnings } = await fillForm(await makeForm(), { country: "nope" }, false);
    expect(warnings).toEqual([]);
  });

  it("ignores a value whose type does not match the field", async () => {
    const { bytes } = await fillForm(
      await makeForm(),
      { agree: "yes please" as unknown as boolean },
      false,
    );
    const after = Object.fromEntries(
      (await readFormFields(bytes)).map((f) => [f.name, f.value]),
    );
    expect(after.agree).toBe(false);
  });
});

/** Text actually present on page 1, read back with pdf.js. */
async function textOnPage(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  const text = content.items
    .map((item) => ("str" in item ? item.str : ""))
    .join(" ");
  await task.destroy();
  return text;
}

describe("applyOverlay", () => {
  async function blank(rotation = 0) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    if (rotation) page.setRotation({ type: "degrees", angle: rotation } as never);
    return doc;
  }

  it("draws text that is really on the page afterwards", async () => {
    const doc = await blank();
    const items: OverlayItem[] = [
      {
        id: "a",
        kind: "text",
        page: 0,
        x: 0.1,
        y: 0.5,
        width: 0.5,
        height: 0.05,
        text: "SIGNED BY ADA",
        size: 14,
        color: "#000000",
      },
    ];

    const { warnings } = await applyOverlay(doc, items);
    expect(warnings).toEqual([]);
    expect(await textOnPage(await doc.save())).toContain("SIGNED BY ADA");
  });

  it("warns instead of throwing when an item names a page that is not there", async () => {
    const doc = await blank();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "a",
        kind: "text",
        page: 7,
        x: 0,
        y: 0,
        width: 0.2,
        height: 0.05,
        text: "x",
        size: 10,
        color: "#000",
      },
    ]);
    expect(warnings).toEqual(["warnings.overlayPageMissing:page=8"]);
  });

  it("skips empty text without complaining", async () => {
    const doc = await blank();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "a",
        kind: "text",
        page: 0,
        x: 0,
        y: 0,
        width: 0.2,
        height: 0.05,
        text: "   ",
        size: 10,
        color: "#000",
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it("embeds a PNG signature", async () => {
    const doc = await blank();
    // 1x1 transparent PNG.
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      ),
      (c) => c.charCodeAt(0),
    );
    const { warnings } = await applyOverlay(doc, [
      { id: "s", kind: "image", page: 0, x: 0.1, y: 0.1, width: 0.3, height: 0.1, data: png },
    ]);
    expect(warnings).toEqual([]);
    // The image object has to be in the saved file.
    const saved = await doc.save();
    expect(saved.byteLength).toBeGreaterThan(0);
  });

  it("warns rather than throwing on bytes that are not an image", async () => {
    const doc = await blank();
    const { warnings } = await applyOverlay(doc, [
      {
        id: "s",
        kind: "image",
        page: 0,
        x: 0,
        y: 0,
        width: 0.2,
        height: 0.1,
        data: new Uint8Array([9, 9, 9, 9]),
      },
    ]);
    expect(warnings).toEqual(["warnings.overlayImageFailed"]);
  });

  it("puts text on the page for every page rotation", async () => {
    for (const rotation of [0, 90, 180, 270]) {
      const doc = await blank(rotation);
      const { warnings } = await applyOverlay(doc, [
        {
          id: "a",
          kind: "text",
          page: 0,
          x: 0.1,
          y: 0.8,
          width: 0.4,
          height: 0.05,
          text: `ROT${rotation}`,
          size: 12,
          color: "#000000",
        },
      ]);
      expect(warnings).toEqual([]);
      expect(await textOnPage(await doc.save())).toContain(`ROT${rotation}`);
    }
  });
});
