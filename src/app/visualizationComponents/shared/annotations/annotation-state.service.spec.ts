import { AnnotationStateService } from './annotation-state.service';

describe('annotation dataset ownership', () => {
  let common: any, service: AnnotationStateService;
  beforeEach(() => {
    common = { session: { state: {}, files: [{ name: 'same.csv' }], data: {} } };
    service = new AnnotationStateService(common);
  });
  it('keeps source identity across analysis rebuilds and saved-session reopen', () => {
    const key = service.datasetKey;
    common.session.data = { nodes: [] };
    expect(service.datasetKey).toBe(key);
    common.session = JSON.parse(JSON.stringify(common.session));
    expect(service.datasetKey).toBe(key);
  });
  it('distinguishes a replacement file with the same filename', () => {
    const key = service.datasetKey;
    common.session.files = [{ name: 'same.csv' }];
    expect(service.datasetKey).not.toBe(key);
  });
  it('distinguishes an actual new session while retaining the files', () => {
    const key = service.datasetKey;
    common.session.state = {};
    expect(service.datasetKey).not.toBe(key);
  });
});
