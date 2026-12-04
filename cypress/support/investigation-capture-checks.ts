export const captureMapStyle = {
  version: 8, sources: {},
  layers: [{ id: 'synthetic-background', type: 'background', paint: { 'background-color': '#0b4d58' } }],
};

/** A real versioned snapshot with two simultaneously visible panes and no remote tile dependency. */
export function mixedCaptureSnapshot(win: any): Promise<any> {
  const common = win.commonService, session = common.session;
  const widgets = { ...session.style.widgets, 'map-basemap-show': true, 'map-satellite-show': false,
    'map-countries-show': false, 'map-states-show': false, 'map-counties-show': false,
    'map-countries-labels-show': false, 'map-states-labels-show': false, 'map-counties-labels-show': false };
  const investigation = { ...session.investigation,
    viewStates: { ...session.investigation.viewStates, Map: { center: [33.75, -84.39], zoom: 12 } } };
  return common.investigationSessions.capture({ session: { ...session, investigation, style: { ...session.style, widgets } },
    tabs: [{ label: '2D Network', tabTitle: '2D Network', isActive: true }, { label: 'Map', tabTitle: 'Map', isActive: false }],
    dashboardLayout: { root: { type: 'row', content: ['2D Network', 'Map'].map(name => ({
      type: 'stack', size: '50%', activeItemIndex: 0, content: [{ type: 'component', componentType: name, title: name }],
    })) } },
  });
}

/** Read the actual retained PNG in the application's realm, restricting checks to each source region. */
export async function capturePixelCounts(win: any, figure: any, probes: Record<string, {selector: string; color?: number[]; nodeId?: string}>): Promise<any> {
  const image = new win.Image(); image.src = figure.dataUrl; await image.decode();
  const canvas = win.document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
  const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0);
  const wrapper = win.document.getElementById('visualwrapper').getBoundingClientRect(), scale = figure.context.options.scale || 1;
  const counts: Record<string, number> = {};
  for (const [name, probe] of Object.entries(probes)) {
    let color = probe.color;
    if (probe.nodeId) {
      const sample = win.document.createElement('canvas').getContext('2d');
      sample.fillStyle = win.commonService.visuals.twoD.sigmaRenderer.getGraph().getNodeAttributes(probe.nodeId).color;
      sample.fillRect(0, 0, 1, 1);
      color = Array.from(sample.getImageData(0, 0, 1, 1).data).slice(0, 3) as number[];
    }
    if (!color) throw new Error(`No expected pixel color for ${name}`);
    const element = Array.from(win.document.querySelectorAll(probe.selector) as NodeListOf<HTMLElement>).find(element => {
      const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0 && win.getComputedStyle(element).visibility !== 'hidden';
    });
    if (!element) throw new Error(`No visible image source for ${name}`);
    const box = element.getBoundingClientRect(), x = Math.max(0, Math.floor((box.left - wrapper.left) * scale) - 2),
      y = Math.max(0, Math.floor((box.top - wrapper.top) * scale) - 2);
    const width = Math.min(image.width - x, Math.ceil(box.width * scale) + 4), height = Math.min(image.height - y, Math.ceil(box.height * scale) + 4);
    if (width <= 0 || height <= 0) throw new Error(`Image source is outside the exported canvas: ${name}`);
    const pixels = context.getImageData(x, y, width, height).data;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) if (color.every((value, channel) => Math.abs(pixels[index + channel] - value) < 4)) count++;
    counts[name] = count;
  }
  return {width: image.width, height: image.height, counts};
}

export const networkCaptureProbes = {
  orangeNodes: {selector: '#sigma-network', color: [255,127,0]},
  blueNode: {selector: '#sigma-network', nodeId: 'C'},
  mixedBlue: {selector: '.style-key-table__duo-swatch', color: [31,120,180]},
  mixedLightBlue: {selector: '.style-key-table__duo-swatch', color: [166,206,227]},
};
