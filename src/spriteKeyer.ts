export interface ProcessedSprites {
  /** Official Head + White Pleated Ruff Collar ONLY (torso & baked-in wings cleanly stripped!) */
  headCollar: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function chromaKeyToCanvas(img: HTMLImageElement, size = 512): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, size, size);

  const imageData = ctx.getImageData(0, 0, size, size);
  const d = imageData.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    const maxRB = Math.max(r, b);
    const greenExcess = g - maxRB;

    if (greenExcess > 48 && g > 110) {
      d[i + 3] = 0;
    } else if (greenExcess > 16 && g > 85) {
      const t = (greenExcess - 16) / (48 - 16);
      d[i + 3] = Math.round((1 - t) * 255);
      d[i + 1] = Math.min(g, maxRB + 6);
    } else if (greenExcess > 6) {
      d[i + 1] = Math.min(g, maxRB + 6);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * Extracts ONLY the official head + scalloped white pleated ruff collar,
 * cleanly erasing the lower torso and baked-in folded wings so that
 * body, feet, wings, fire aura, and expressions are 100% independent unified layers!
 */
function extractHeadAndCollar(sourceCanvas: HTMLCanvasElement): string {
  const size = sourceCanvas.width;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(sourceCanvas, 0, 0);

  const imageData = ctx.getImageData(0, 0, size, size);
  const d = imageData.data;

  const cutY = new Int32Array(size);
  const minScanY = Math.round(size * 0.42);
  const maxScanY = Math.round(size * 0.62);

  for (let x = 0; x < size; x++) {
    let lowestRuff = -1;
    for (let y = minScanY; y <= maxScanY; y++) {
      const idx = (y * size + x) * 4;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const a = d[idx + 3];
      if (a > 180 && r > 180 && g > 180 && b > 188) {
        lowestRuff = y;
      }
    }
    cutY[x] = lowestRuff >= 0 ? lowestRuff + 6 : minScanY;
  }

  for (let x = 0; x < size; x++) {
    const limit = cutY[x];
    for (let y = limit; y < size; y++) {
      const idx = (y * size + x) * 4;
      d[idx + 3] = 0;
    }
  }

  // Cleanly erase the two baked-in eyes on the face using local forehead color
  // so that ALL expressions (normal, !, closed, bored, dizzy) live in ONE
  // mutually exclusive independent expression layer with ZERO overlap!
  const sampleY = Math.round(size * 0.27);
  const eyeBoxes = [
    { x0: Math.round(size * 0.305), x1: Math.round(size * 0.435), y0: Math.round(size * 0.302), y1: Math.round(size * 0.388) },
    { x0: Math.round(size * 0.565), x1: Math.round(size * 0.695), y0: Math.round(size * 0.302), y1: Math.round(size * 0.388) },
  ];

  for (const box of eyeBoxes) {
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    const rx = (box.x1 - box.x0) / 2;
    const ry = (box.y1 - box.y0) / 2;

    for (let y = box.y0; y <= box.y1; y++) {
      for (let x = box.x0; x <= box.x1; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const distSq = nx * nx + ny * ny;
        if (distSq <= 1.0) {
          // Sample forehead pixel directly above this column for 100% invisible seamless fill
          const sIdx = (sampleY * size + x) * 4;
          const idx = (y * size + x) * 4;
          const blend = distSq > 0.72 ? (1.0 - distSq) / 0.28 : 1.0;
          d[idx] = Math.round(d[idx] * (1 - blend) + d[sIdx] * blend);
          d[idx + 1] = Math.round(d[idx + 1] * (1 - blend) + d[sIdx + 1] * blend);
          d[idx + 2] = Math.round(d[idx + 2] * (1 - blend) + d[sIdx + 2] * blend);
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function loadMephistoSprites(): Promise<ProcessedSprites> {
  const idleImg = await loadImage('/sprites/mephisto_idle.jpg');
  const idleCanvas = chromaKeyToCanvas(idleImg);

  return {
    headCollar: extractHeadAndCollar(idleCanvas),
  };
}
