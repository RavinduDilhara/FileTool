"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDynamicTranslations } from "@/i18n/dynamic";

/**
 * Draw-your-signature pad.
 *
 * Pointer events, not mouse+touch: one code path covers mouse, finger and
 * stylus, and gives pressure-independent behaviour on a trackpad. The canvas
 * is backed at device pixel ratio so a signature drawn on a phone is not a
 * blurry 1x bitmap when it lands in the PDF.
 *
 * Exports a PNG with a TRANSPARENT background, so the signature sits over the
 * page's own ruling rather than on a white patch.
 */
/** A trimmed signature bitmap: PNG bytes plus its true pixel size. */
export type SignatureBitmap = { data: Uint8Array; width: number; height: number };

export function SignaturePad({
  onChange,
  disabled,
}: {
  /** The trimmed signature, or null once cleared. */
  onChange: (signature: SignatureBitmap | null) => void;
  disabled: boolean;
}) {
  const t = useDynamicTranslations();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const [empty, setEmpty] = useState(true);

  // Size the backing store to the element, at device resolution.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0) return;
      canvas.width = Math.round(rect.width * ratio);
      canvas.height = Math.round(rect.height * ratio);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0f172a";
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  /**
   * Export only the ink.
   *
   * The pad is a fixed rectangle but a signature occupies a small, arbitrary
   * part of it — typically under a tenth of the area. Exporting the whole
   * canvas puts that empty margin into the PDF, so the signature lands as a
   * tiny squiggle adrift in a large transparent box, and the user has to
   * enlarge the box enormously to make the ink readable. Cropping to the
   * alpha bounding box makes the placed item BE the signature, and gives it a
   * true aspect ratio to preserve while resizing.
   */
  const emit = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;

    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;

    const { data, width, height } = context.getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    );

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Alpha only: the stroke colour is irrelevant, and the background is
        // transparent so the signature sits over the page's own ruling.
        if (data[(y * width + x) * 4 + 3] !== 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < 0) {
      onChange(null);
      return;
    }

    // A little breathing room so the stroke is not clipped at the very edge.
    const pad = 4;
    const left = Math.max(0, minX - pad);
    const top = Math.max(0, minY - pad);
    const cropWidth = Math.min(width, maxX + pad + 1) - left;
    const cropHeight = Math.min(height, maxY + pad + 1) - top;

    const trimmed = document.createElement("canvas");
    trimmed.width = cropWidth;
    trimmed.height = cropHeight;
    trimmed
      .getContext("2d")
      ?.drawImage(canvas, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);

    trimmed.toBlob((blob) => {
      if (!blob) return;
      void blob.arrayBuffer().then((buffer) =>
        onChange({
          data: new Uint8Array(buffer),
          width: cropWidth,
          height: cropHeight,
        }),
      );
    }, "image/png");
  }, [onChange]);

  function position(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    // Capture so a stroke that leaves the canvas still ends cleanly.
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = position(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = position(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    dirty.current = true;
    if (empty) setEmpty(false);
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    if (dirty.current) emit();
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    dirty.current = false;
    setEmpty(true);
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvasRef}
        aria-label={t("common.signaturePad")}
        className="h-40 w-full touch-none rounded-2xl border-2 border-dashed border-brand-200 bg-gradient-to-br from-white to-brand-50/40"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">{t("common.signatureHint")}</p>
        <Button type="button" variant="ghost" disabled={disabled || empty} onClick={clear}>
          <Eraser className="size-4" aria-hidden />
          {t("common.clear")}
        </Button>
      </div>
    </div>
  );
}
