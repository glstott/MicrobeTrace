import { investigationReportReadiness, InvestigationReportNotReadyError, requireInvestigationReportCaptions, reportFigureState, validReportOverride } from './investigation-report-readiness';
import { InvestigationSessionService } from './investigation-session.service';
import { createInvestigationWorkspace } from './investigation-state';

describe('Report caption readiness', () => {
  const image = { id: 'stable-figure', filename: 'network.png', view: '2D Network', caption: '' };
  it('requires a reason and acknowledgement for a draft override, bound to the exact current figures', () => {
    const figures=[image], override={reason:'Unreviewed draft for collaboration',acknowledgedAt:'2026-11-13T12:00:00Z',figureState:reportFigureState(figures)};
    expect(()=>requireInvestigationReportCaptions(figures)).toThrowError(InvestigationReportNotReadyError);
    expect(()=>requireInvestigationReportCaptions(figures,override)).not.toThrow();
    for(const invalid of [{...override,reason:' '},{...override,acknowledgedAt:'invalid'}, {...override,figureState:'wrong'}])expect(validReportOverride(figures,invalid)).toBeFalse();
    for(const changes of [{caption:'Changed'}, {captionLanguage:'fr'}, {title:'Changed'}, {sha256:'changed'}])
      expect(()=>requireInvestigationReportCaptions([{...image,...changes}],override)).toThrowError(InvestigationReportNotReadyError);
  });
  it('accepts no images and meaningful plain-text captions; rejects missing, whitespace, filename and view-only text by stable ID', () => {
    expect(investigationReportReadiness().ready).toBeTrue();
    for (const caption of [undefined, '', ' \n ', 'NETWORK.PNG', '2d network', '2D Network: network.png']) {
      const result = investigationReportReadiness([{ ...image, caption }]);
      expect(result.ready).withContext(String(caption)).toBeFalse();
      expect(result.issues[0].figureId).toBe(image.id);
    }
    const caption = 'Blue circles mark cases in the northern cohort; solid lines show contact relationships.';
    const described = { ...image, caption, sha256: 'a'.repeat(64) };
    expect(investigationReportReadiness([described]).issues[0].kind).toBe('review');
    const reviewed = { ...described, accessibilityReview: { reviewedAt: '2026-11-13T12:00:00Z', imageSha256: described.sha256, title: '', caption } };
    expect(investigationReportReadiness([reviewed]).ready).toBeTrue();
    for (const changed of [{...reviewed,caption: caption + ' Changed.'},{...reviewed,title:'Changed'}, {...reviewed,sha256:'b'.repeat(64)}]) {
      expect(investigationReportReadiness([changed]).issues[0].kind).toBe('review');
    }
    expect(() => requireInvestigationReportCaptions([image])).toThrowError(InvestigationReportNotReadyError);
  });
  it('does not change legacy state, figures, or completed results, and does not persist readiness', async () => {
    const sessions = new InvestigationSessionService(), workspace = createInvestigationWorkspace();
    const session: any = { data: { nodes: [{ _id: 'A' }], links: [] }, state: {}, style: { widgets: { 'link-threshold': 3 } }, network: {}, files: [], investigation: workspace };
    const saved = await sessions.capture({session, tabs:[]});
    const before = JSON.stringify(saved);
    investigationReportReadiness(saved.investigation.figures);
    expect(JSON.stringify(saved)).toBe(before);
    expect(saved.schemaVersion).toBe(5);
    expect(Object.keys(saved.investigation)).not.toContain('ready');
  });
});
