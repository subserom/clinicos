import { expect, type Locator } from '@playwright/test';

export async function expectAlignedControls(controls: Locator, count?: number) {
  if (count !== undefined) await expect(controls).toHaveCount(count);
  const boxes = await controls.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { top, bottom, height } = node.getBoundingClientRect();
      return { top, bottom, height };
    }),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (const [index, a] of boxes.entries()) {
    expect(a.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(a.height - boxes[0].height)).toBeLessThanOrEqual(1);
    for (const b of boxes.slice(index + 1)) {
      // Wrapping a complete control to a new row is expected on smaller screens.
      if (Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top)) continue;
      expect(Math.abs(a.top - b.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(a.bottom - b.bottom)).toBeLessThanOrEqual(1);
    }
  }
}
