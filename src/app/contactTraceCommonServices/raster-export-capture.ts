export interface RasterExportImage {
  index: number;
  dataUrl: string;
  width: number;
  height: number;
}
export interface RasterNetworkImage { id: string; dataUrl: string; width: number; height: number }

/** Wait for the actual target, including its ancestors, rather than just a UI paint. */
export function waitForRasterExportReady(elements: HTMLElement[], ready = () => true, timeoutMs = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    let frame = 0, previous = '', stableFrames = 0;
    const finish = (error?: Error) => { clearTimeout(timeout); cancelAnimationFrame(frame); error ? reject(error) : resolve(); };
    const timeout = window.setTimeout(() => finish(new Error('Show the view and wait for it to finish rendering, then export again.')), timeoutMs);
    const check = () => {
      try {
        const bounds: number[] = [];
        let settled = elements.length > 0 && ready() && document.fonts?.status !== 'loading';
        for (const target of elements) {
          const box = target.getBoundingClientRect();
          settled &&= target.isConnected && box.width > 0 && box.height > 0;
          bounds.push(box.left, box.top, box.width, box.height);
          for (let element: HTMLElement | null = target; element; element = element.parentElement) {
            const style = getComputedStyle(element);
            settled &&= style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) >= .999;
          }
          settled &&= !(target.getAnimations?.({ subtree: true }) || []).some(animation =>
            animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().iterations));
          const jquery = (window as any).jQuery;
          if (jquery) settled &&= !jquery(target).is(':animated') && !jquery(target).find(':animated').length;
        }
        const signature = bounds.join(',');
        stableFrames = settled && signature === previous ? stableFrames + 1 : 0;
        previous = settled ? signature : '';
        if (stableFrames >= 2) finish(); else frame = requestAnimationFrame(check);
      } catch (error) { finish(error instanceof Error ? error : new Error('The view could not be prepared for export.')); }
    };
    frame = requestAnimationFrame(check);
  });
}

export function visibleNetworkExportHost(elements: HTMLElement[]): HTMLElement | undefined {
  return elements.flatMap(element => [element, ...Array.from(element.querySelectorAll<HTMLElement>('#sigma-network, #cy'))])
    .find(element => ['sigma-network', 'cy'].includes(element.id) && element.getBoundingClientRect().width > 0
      && element.getBoundingClientRect().height > 0 && getComputedStyle(element).visibility !== 'hidden');
}

/** Use the renderer's synchronous WebGL readback, shared with Network image export. */
export async function captureRasterNetwork(elements: HTMLElement[], network: any, scale: number): Promise<RasterNetworkImage | undefined> {
  const host = visibleNetworkExportHost(elements);
  if (!host) return;
  if (!network?.exportRendererComposite) throw new Error('The network image is not ready. Wait for the view and export again.');
  const image = await network.exportRendererComposite(scale, true);
  return { id: host.id, dataUrl: image.pngDataUrl, width: image.width, height: image.height };
}

/** Flatten native color controls and nested flex swatches without touching the live DOM. */
export function captureRasterSwatches(elements: HTMLElement[], scale = 1): RasterExportImage[] {
  const swatches = Array.from(document.querySelectorAll<HTMLElement>('.style-key-table__duo-swatch'));
  return swatches.flatMap((swatch, index) => {
    const box = swatch.getBoundingClientRect();
    if (!elements.some(element => element === swatch || element.contains(swatch)) || !box.width || !box.height) return [];
    const canvas = document.createElement('canvas'), ratio = Math.max(1, Number(scale) || 1);
    canvas.width = Math.ceil(box.width * ratio); canvas.height = Math.ceil(box.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to capture the relationship color key.');
    context.scale(ratio, ratio);
    context.fillStyle = getComputedStyle(swatch).backgroundColor; context.fillRect(0, 0, box.width, box.height);
    const inner = swatch.querySelector<HTMLElement>('.style-key-table__duo-inner');
    if (inner) {
      const rect = inner.getBoundingClientRect(), style = getComputedStyle(inner);
      const border = parseFloat(style.borderTopWidth) || 0;
      context.fillStyle = style.backgroundColor; context.fillRect(rect.left - box.left, rect.top - box.top, rect.width, rect.height);
      if (border) {
        context.lineWidth = border; context.strokeStyle = style.borderTopColor;
        context.strokeRect(rect.left - box.left + border / 2, rect.top - box.top + border / 2, rect.width - border, rect.height - border);
      }
    }
    swatch.querySelectorAll<HTMLElement>('[data-color-segment]').forEach(segment => {
      const rect = segment.getBoundingClientRect(), style = getComputedStyle(segment);
      context.globalAlpha = Number(style.opacity || 1);
      context.fillStyle = segment instanceof HTMLInputElement ? segment.value : style.backgroundColor;
      context.fillRect(rect.left - box.left, rect.top - box.top, rect.width, rect.height);
    });
    return [{ index, dataUrl: canvas.toDataURL('image/png'), width: box.width, height: box.height }];
  });
}

export async function applyRasterExportImages(document: Document, network: RasterNetworkImage | undefined, swatches: RasterExportImage[]): Promise<void> {
  const loads: Promise<void>[] = [];
  const imageFor = (source: string, width: number, height: number) => {
    const image = document.createElement('img'); image.src = source; image.width = Math.round(width); image.height = Math.round(height);
    loads.push(image.decode()); return image;
  };
  if (network) {
    const host = document.getElementById(network.id);
    if (!host) throw new Error('The network view changed while preparing the image. Export again.');
    const image = imageFor(network.dataUrl, network.width, network.height);
    image.alt = 'Captured network'; image.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
    host.replaceChildren(image);
  }
  const clonedSwatches = document.querySelectorAll<HTMLElement>('.style-key-table__duo-swatch');
  for (const snapshot of swatches) {
    const swatch = clonedSwatches[snapshot.index]; if (!swatch) continue;
    const image = imageFor(snapshot.dataUrl, snapshot.width, snapshot.height);
    image.alt = swatch.getAttribute('aria-label') || 'Relationship colors';
    image.style.cssText = `display:inline-block;vertical-align:middle;width:${snapshot.width}px;height:${snapshot.height}px`;
    swatch.replaceWith(image);
  }
  document.querySelectorAll('.transparency-symbol').forEach(control => control.remove());
  document.querySelectorAll<HTMLInputElement>('input[type=color]').forEach(input => {
    const span = document.createElement('span');
    span.style.cssText = 'display:inline-block;width:42px;height:17px;margin:4px;border:1px solid #777';
    span.style.backgroundColor = input.value || input.getAttribute('value') || '#ffffff';
    span.style.opacity = input.style.opacity || '1'; input.replaceWith(span);
  });
  await Promise.all(loads);
}
