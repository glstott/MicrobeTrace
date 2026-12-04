import { applyRasterExportImages, captureRasterNetwork, captureRasterSwatches, waitForRasterExportReady } from './raster-export-capture';

describe('Raster export content', () => {
  let root: HTMLDivElement;
  beforeEach(() => { root = document.createElement('div'); root.style.cssText = 'width:200px;height:100px'; document.body.append(root); });
  afterEach(() => root.remove());
  it('waits for a fading ancestor, pending layout and camera work before capturing', async () => {
    let ready = false, finished = false; root.style.opacity = '0';
    const waiting = waitForRasterExportReady([root], () => ready, 2000).then(() => finished = true);
    await new Promise(resolve => setTimeout(resolve, 70)); expect(finished).toBeFalse();
    root.style.opacity = '1'; await new Promise(resolve => setTimeout(resolve, 70)); expect(finished).toBeFalse();
    ready = true; await waiting; expect(finished).toBeTrue();
  });
  it('explains a hidden/unready view instead of waiting forever or returning a blank image', async () => {
    root.style.display = 'none';
    await expectAsync(waitForRasterExportReady([root], () => true, 80)).toBeRejectedWithError(/Show the view/);
  });
  it('preserves span and native-input segment colors, weights and alpha without changing live controls', async () => {
    root.innerHTML = `<div class="style-key-table__duo-swatch" style="display:inline-block;width:42px;height:18px;background:white"><div class="style-key-table__duo-inner" style="display:flex;width:42px;height:18px;border:1px solid black;box-sizing:border-box"><span data-color-segment="0" style="background:rgb(255,0,0);flex:1"></span><input type="color" data-color-segment="1" style="flex:3;width:0;border:0;padding:0;opacity:.5"></div></div>`;
    const input = root.querySelector('input')!; input.value = '#0000ff'; expect(input.getAttribute('value')).toBeNull();
    const original = root.innerHTML, snapshots = captureRasterSwatches([root], 2);
    expect(root.innerHTML).toBe(original); expect(input.value).toBe('#0000ff');
    const image = new Image(); image.src = snapshots[0].dataUrl; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0);
    expect(Array.from(context.getImageData(8, 16, 1, 1).data)).toEqual([255,0,0,255]);
    const blue = context.getImageData(60,16,1,1).data; expect(blue[0]).toBeGreaterThan(115); expect(blue[2]).toBe(255);
  });
  it('uses the renderer readback and replaces only cloned pixels, not the live drawing surface', async () => {
    root.innerHTML = '<div id="sigma-network" style="position:relative;width:100px;height:50px"><canvas></canvas></div>';
    const canvas = document.createElement('canvas'); canvas.width = 100; canvas.height = 50;
    canvas.getContext('2d')!.fillRect(0,0,100,50);
    const exporter = { exportRendererComposite: jasmine.createSpy().and.resolveTo({ pngDataUrl: canvas.toDataURL(), width:100, height:50 }) };
    const snapshot = await captureRasterNetwork([root], exporter, 2);
    expect(exporter.exportRendererComposite).toHaveBeenCalledOnceWith(2,true);
    const frame = document.createElement('iframe'); document.body.append(frame);
    try {
      const cloned = frame.contentDocument!; cloned.body.innerHTML = root.innerHTML;
      await applyRasterExportImages(cloned,snapshot,[]);
      expect(cloned.querySelector('#sigma-network img')).not.toBeNull();
      expect(cloned.querySelector('#sigma-network canvas')).toBeNull();
      expect(root.querySelector('canvas')).not.toBeNull(); expect(root.querySelector('img')).toBeNull();
    } finally { frame.remove(); }
  });
  it('keeps current native color values and hides both old and button-based alpha controls in the clone', async () => {
    const frame = document.createElement('iframe'); document.body.append(frame);
    try {
      const cloned = frame.contentDocument!; cloned.body.innerHTML = '<input type="color"><a class="transparency-symbol">alpha</a><button class="transparency-symbol">alpha</button>';
      cloned.querySelector('input')!.value = '#123456';
      await applyRasterExportImages(cloned,undefined,[]);
      expect(cloned.querySelector('span')!.style.backgroundColor).toBe('rgb(18, 52, 86)');
      expect(cloned.querySelector('.transparency-symbol')).toBeNull();
    } finally { frame.remove(); }
  });
});
