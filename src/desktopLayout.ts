interface Rectangle { x: number; y: number; width: number; height: number }

export function placeDesktopSettings(pet: Rectangle, work: Rectangle, dpi: number): Rectangle {
  const width = Math.min(work.width, Math.round(306 * dpi));
  const height = Math.min(work.height, Math.round(440 * dpi));
  const gap = Math.round(8 * dpi);
  const right = work.x + work.width;
  const bottom = work.y + work.height;
  const leftX = pet.x - gap - width;
  const rightX = pet.x + pet.width + gap;
  const aboveY = pet.y - gap - height;
  const belowY = pet.y + pet.height + gap;
  const centerX = pet.x + (pet.width - width) / 2;
  let x = leftX;
  let y = pet.y + pet.height - height;
  if (leftX < work.x) {
    if (rightX + width <= right) x = rightX;
    else if (aboveY >= work.y) { x = centerX; y = aboveY; }
    else if (belowY + height <= bottom) { x = centerX; y = belowY; }
    else if (right - rightX > pet.x - work.x) x = rightX;
  }
  return {
    x: Math.round(Math.max(work.x, Math.min(x, right - width))),
    y: Math.round(Math.max(work.y, Math.min(y, bottom - height))),
    width, height,
  };
}
