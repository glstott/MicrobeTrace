/// <reference types="cypress" />
import { installSaveAsCaptureHook, writeCapturedDownloadToDisk } from '../../support/journey-helpers';
import { captureMapStyle, capturePixelCounts, mixedCaptureSnapshot, networkCaptureProbes } from '../../support/investigation-capture-checks';

function loaded(): void {
  cy.window({timeout:30000,log:false}).should((win:any)=>{
    const common=win.commonService;
    expect(common.session.network.isFullyLoaded).to.equal(true);
    expect(common.session.tabLoaded).to.equal(true);
    expect(common.session.data.nodes.map((node:any)=>node._id).sort().join(',')).to.equal('A,B,C,D,E,F');
    expect(common.pendingDashboardRestore).not.to.exist;
    expect(common.visuals.microbeTrace.applyingPendingDashboardRestore).to.equal(false);
    expect(common.visuals.twoD.isRendererExportPending()).to.equal(false);
  });
}
function openDashboard(filename?: string, scale=1): void {
  cy.get('[data-testid="app-file-menu-button"]').click();cy.get('[data-testid="app-file-menu-export-dashboard"]').click();
  if(filename)cy.get('#dashboard-export-filename').clear().type(filename);
  if(scale!==1){
    cy.contains('.p-dialog-title','Export Dashboard').closest('.p-dialog').contains('button','Advanced').click();
    cy.get('#dashboard-export-scale').clear().type(String(scale)).blur();
  }
}
function exportDashboard(): void {cy.get('[data-testid="dashboard-export-confirm"]').click();}
function retained(count=1): void {
  cy.window({timeout:60000,log:false}).should((win:any)=>{
    expect(win.commonService.visuals.microbeTrace.exportService.getExportProgress().active).to.equal(false);
    expect(win.commonService.session.investigation.figures).to.have.length(count);
    expect(win.__mtCapturedDownloads.filter((file:any)=>file.fileName.endsWith('.png'))).to.have.length(count);
  });
}
function equalCamera(actual:any,expected:any): void {
  for(const key of ['centerX','centerY','graphUnitsPerPixel'])expect(actual[key],key).to.be.closeTo(expected[key],1e-7);
}

describe('Investigation capture under browser rendering and save concurrency',()=>{
  beforeEach(()=>{
    cy.visit('/?skipEula=1&skipDemoSession=1');
    cy.get('#fileDropRef').selectFile('cypress/fixtures/investigation/02-configured.microbetrace',{force:true});
    loaded(); installSaveAsCaptureHook();
  });

  it('waits for a real camera animation and records the final visible camera without changing results',()=>{
    let before:string;
    openDashboard('animated-camera');
    cy.window({log:false}).then((win:any)=>{
      const common=win.commonService,view=common.visuals.twoD,renderer=view.sigmaRenderer.getRenderer(),camera=renderer.getCamera(),state=camera.getState();
      before=JSON.stringify(common.session.investigation.calculations);
      const original=view.exportRendererComposite.bind(view);
      view.exportRendererComposite=async(...args:any[])=>{
        win.__cameraReadback={moving:camera.isAnimating(),view:view.getRendererViewState()};return original(...args);
      };
      camera.animate({...state,x:state.x+.01,ratio:state.ratio*1.08},{duration:800});
      expect(camera.isAnimating(),'real renderer camera is moving').to.equal(true);
    });
    exportDashboard();retained();
    cy.window({log:false}).then((win:any)=>{
      const common=win.commonService,figure=common.session.investigation.figures[0];
      expect(win.__cameraReadback.moving).to.equal(false);
      equalCamera(figure.context.viewStates['2D Network'].camera,win.__cameraReadback.view);
      equalCamera(common.visuals.twoD.getRendererViewState(),win.__cameraReadback.view);
      expect(JSON.stringify(common.session.investigation.calculations)===before,'completed calculations unchanged').to.equal(true);
    });
  });

  it('discards camera movement during readback, preserves the investigation and retries at the new camera',()=>{
    openDashboard('moved-camera');
    cy.window({log:false}).then((win:any)=>{
      const view=win.commonService.visuals.twoD,original=view.exportRendererComposite.bind(view);
      win.__cameraRace={paused:false,restore:()=>view.exportRendererComposite=original};
      view.exportRendererComposite=async(...args:any[])=>{const bitmap=await original(...args);win.__cameraRace.paused=true;await new Promise(resolve=>win.__cameraRace.resume=resolve);return bitmap;};
    });
    exportDashboard();
    cy.window({timeout:30000,log:false}).should((win:any)=>expect(win.__cameraRace.paused).to.equal(true)).then((win:any)=>{
      const view=win.commonService.visuals.twoD,camera=view.getRendererViewState();
      view.setRendererViewState({...camera,centerX:camera.centerX+3,graphUnitsPerPixel:camera.graphUnitsPerPixel*1.08});
      win.__cameraRace.expected=view.getRendererViewState();win.__cameraRace.resume();
    });
    cy.get('[data-testid="image-export-error"]',{timeout:30000}).should('contain','changed while capturing');
    cy.window({log:false}).then(async(win:any)=>{
      const c=win.commonService;await c.visuals.microbeTrace.exportService.flushImageExports(c.session);
      expect(c.session.investigation.figures).to.have.length(0);expect(win.__mtCapturedDownloads).to.have.length(0);win.__cameraRace.restore();
    });
    openDashboard();cy.get('#dashboard-export-filename').should('have.value','moved-camera');exportDashboard();retained();
    cy.window({log:false}).then((win:any)=>{
      const camera=win.commonService.session.investigation.figures[0].context.viewStates['2D Network'].camera;
      equalCamera(camera,win.commonService.visuals.twoD.getRendererViewState());
      expect(camera.centerX).to.be.closeTo(win.__cameraRace.expected.centerX,1e-7);
    });
  });

  for(const phase of ['readback','encoding']){
    it(`makes a save wait for ${phase} and retains the correct historical image record`,()=>{
      const filename=`pending-${phase}-${Date.now()}`,path=`${Cypress.config('downloadsFolder')}/report-capture/${filename}.microbetrace`;
      let saved:any,expectedRegion:string,expectedRun:string;
      openDashboard(filename);
      cy.window({log:false}).then((win:any)=>{
        const c=win.commonService,root=c.visuals.microbeTrace,target=phase==='readback'?c.visuals.twoD:root,
          method=phase==='readback'?'exportRendererComposite':'exportCanvasToBlob',original=target[method].bind(target);
        expectedRegion=c.session.data.nodes[0].Region;expectedRun=c.session.investigation.calculations['network-statistics'].id;
        win.__pendingImage={paused:false,saved:false,waitingForImage:false,flushFinished:false};
        const flush=root.exportService.flushImageExports.bind(root.exportService);
        root.exportService.flushImageExports=async(session:any)=>{win.__pendingImage.waitingForImage=true;await flush(session);win.__pendingImage.flushFinished=true;};
        target[method]=async(...args:any[])=>{const image=await original(...args);win.__pendingImage.paused=true;await new Promise(resolve=>win.__pendingImage.resume=resolve);return image;};
      });
      exportDashboard();
      cy.window({timeout:30000,log:false}).should((win:any)=>expect(win.__pendingImage.paused).to.equal(true)).then((win:any)=>{
        const c=win.commonService,root=c.visuals.microbeTrace;
        if(phase==='encoding'){
          c.session.data.nodes[0].Region='Edited after pixel capture';
          c.session.investigation.calculations['network-statistics']={...c.session.investigation.calculations['network-statistics'],id:'completed-after-capture'};
          c.invalidateInvestigationInputs();
        }
        // Queue the real Save action while the progress overlay owns pointer interaction.
        root.saveFileName=filename;root.selectedSaveFileType='session';
        root.DisplayStashDialog('Save').then(()=>win.__pendingImage.saved=true);
      });
      cy.window({log:false}).should((win:any)=>{
        expect(win.commonService.visuals.microbeTrace.sessionSaving).to.equal(true);
        expect(win.__pendingImage.saved).to.equal(false);
        expect(win.__pendingImage.waitingForImage).to.equal(true);
        expect(win.__pendingImage.flushFinished).to.equal(false);
        expect(win.__mtCapturedDownloads).to.have.length(0);
      }).then((win:any)=>win.__pendingImage.resume());
      retained();
      cy.window({timeout:30000,log:false}).should((win:any)=>expect(win.__pendingImage.saved).to.equal(true));
      writeCapturedDownloadToDisk(`${filename}.microbetrace`,path);
      cy.readFile(path,'utf8',{log:false}).then(text=>{
        saved=JSON.parse(text);const figure=saved.investigation.figures[0],evidence=saved.investigation.figureEvidence[figure.evidenceId];
        expect(saved.investigation.figures).to.have.length(1);
        expect(evidence.data.nodes[0].Region).to.equal(expectedRegion);
        expect(evidence.calculations['network-statistics'].id).to.equal(expectedRun);
        expect(saved.session.data.nodes[0].Region).to.equal(phase==='encoding'?'Edited after pixel capture':expectedRegion);
        expect(saved.investigation.calculations['network-statistics'].id).to.equal(phase==='encoding'?'completed-after-capture':expectedRun);
      });
      cy.window({log:false}).then((win:any)=>{
        const figure=saved.investigation.figures[0],image=win.__mtCapturedDownloads.find((file:any)=>file.fileName===figure.filename);
        expect(image.dataUrl===figure.dataUrl,'saved image is the exact downloaded image').to.equal(true);
      });
      cy.visit('/?skipEula=1&skipDemoSession=1');cy.get('#fileDropRef').selectFile(path,{force:true});loaded();
      cy.window({log:false}).then((win:any)=>{
        const workspace=win.commonService.session.investigation;
        expect(JSON.stringify(workspace.figures)===JSON.stringify(saved.investigation.figures),'reopened image record').to.equal(true);
        expect(JSON.stringify(workspace.calculations)===JSON.stringify(saved.investigation.calculations),'no replacement calculations').to.equal(true);
      });
    });
  }

  it('explains a real readiness timeout, releases saves and permits retry with the same filename',()=>{
    openDashboard('capture-recovery');
    cy.window({log:false}).then(win=>{
      const style=win.document.createElement('style');style.id='capture-unready';
      style.textContent='#visualwrapper { opacity: .5 !important; }';win.document.head.append(style);
    });exportDashboard();
    cy.get('[data-testid="image-export-error"]',{timeout:15000}).find('[role="alert"]').should('contain','Show the view');
    cy.window({log:false}).then(async(win:any)=>{
      const c=win.commonService;await c.visuals.microbeTrace.exportService.flushImageExports(c.session);
      expect(c.session.investigation.figures).to.have.length(0);expect(win.__mtCapturedDownloads).to.have.length(0);
    });
    cy.get('#capture-unready').then(style=>style.remove());openDashboard();
    cy.get('#dashboard-export-filename').should('have.value','capture-recovery');exportDashboard();retained();
    cy.window({log:false}).then((win:any)=>expect(win.__mtCapturedDownloads[0].fileName).to.equal('capture-recovery.png'));
  });

  for(const scale of [2,5]){
    it(`retains network and mixed-source colors at export scale ${scale}`,()=>{
      let width:number,height:number;
      openDashboard(`scale-${scale}`,scale);
      cy.get('#visualwrapper').then(element=>{const box=element[0].getBoundingClientRect();width=box.width;height=box.height;});
      exportDashboard();retained();
      cy.window({log:false}).then(async(win:any)=>{
        const figure=win.commonService.session.investigation.figures[0],pixels=await capturePixelCounts(win,figure,networkCaptureProbes);
        expect(figure.context.options.scale).to.equal(scale);
        expect(pixels.width).to.be.closeTo(width*scale+10,scale*2);expect(pixels.height).to.be.closeTo(height*scale+10,scale*2);
        for(const [name,count] of Object.entries(pixels.counts))expect(count,name).to.be.greaterThan(30*scale);
        expect(win.__mtCapturedDownloads[0].dataUrl===figure.dataUrl,'exact high-resolution bytes retained').to.equal(true);
      });
    });
  }

  it('captures Sigma and a local MapLibre basemap together, including current map and network cameras',()=>{
    cy.intercept('GET','https://tiles.openfreemap.org/styles/liberty*',{body:captureMapStyle,headers:{'access-control-allow-origin':'*','content-type':'application/json'}}).as('localMapStyle');
    cy.window({log:false}).then(win=>mixedCaptureSnapshot(win)).then(snapshot=>{
      cy.visit('/?skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef').selectFile({contents:Cypress.Buffer.from(JSON.stringify(snapshot)),fileName:'mixed-capture.microbetrace',mimeType:'application/json'},{force:true});
    });
    loaded();installSaveAsCaptureHook();cy.wait('@localMapStyle');
    cy.window({timeout:30000,log:false}).should((win:any)=>{
      const map=win.commonService.visuals.gisMap;expect(map.initialSettingsLoaded).to.equal(true);
      expect(map.layers.basemap.getMaplibreMap().loaded()).to.equal(true);
    }).then((win:any)=>win.commonService.visuals.gisMap.lmap.setView([33.75,-84.39],12,{animate:false}));
    cy.get('#sigma-network').should('be.visible');cy.get('.mapStyle canvas.maplibregl-canvas').should('be.visible');loaded();
    openDashboard('mixed-webgl',2);exportDashboard();retained();
    cy.window({log:false}).then(async(win:any)=>{
      const c=win.commonService,figure=c.session.investigation.figures[0],pixels=await capturePixelCounts(win,figure,{
        orangeNodes:networkCaptureProbes.orangeNodes,blueNode:networkCaptureProbes.blueNode,
        basemap:{selector:'.mapStyle',color:[11,77,88]},
      });
      expect(pixels.counts.orangeNodes).to.be.greaterThan(100);expect(pixels.counts.blueNode).to.be.greaterThan(50);
      expect(pixels.counts.basemap,'actual MapLibre canvas pixels survive').to.be.greaterThan(1000);
      equalCamera(figure.context.viewStates['2D Network'].camera,c.visuals.twoD.getRendererViewState());
      expect(figure.context.viewStates.Map.zoom).to.equal(12);
      expect(figure.context.viewStates.Map.center[0]).to.be.closeTo(33.75,.000001);
      expect(figure.context.viewStates.Map.center[1]).to.be.closeTo(-84.39,.000001);
      expect(win.__mtCapturedDownloads[0].dataUrl===figure.dataUrl,'exact mixed-dashboard bytes retained').to.equal(true);
    });
  });
});
