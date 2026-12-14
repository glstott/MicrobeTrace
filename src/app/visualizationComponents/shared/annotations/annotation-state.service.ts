import { Injectable } from '@angular/core';
import { CommonService } from '@app/contactTraceCommonServices/common.service';
import { AnnotationState, VisualizationAnnotation, normalizeAnnotations, annotationContext, annotationId } from './annotation.model';

@Injectable({ providedIn: 'root' })
export class AnnotationStateService {
  private normalized?: AnnotationState;
  constructor(private common: CommonService) {}
  get state(): AnnotationState {
    const session = this.common.session as any;
    const state = (session.state ??= {});
    if (!this.normalized || state.annotations !== this.normalized) state.annotations = this.normalized = normalizeAnnotations(state.annotations);
    return state.annotations;
  }
  get datasetKey(): string {
    const state = this.state;
    if (!state.viewSettings._datasetId) state.viewSettings._datasetId = annotationId();
    // Persist source identities with the session. Analysis rebuilds retain the files;
    // replacing a file creates a new source even when its filename is unchanged.
    const sources = (this.common.session.files || []).map((file: any) => {
      if (!file.annotationSourceId) file.annotationSourceId = annotationId();
      return file.annotationSourceId;
    });
    return annotationContext([state.viewSettings._datasetId, sources]);
  }
  save(record: VisualizationAnnotation): void {
    const state = this.state;
    const validated = normalizeAnnotations({ version: 1, records: [record] }).records[0];
    if (!validated) return;
    const index = state.records.findIndex(r => r.id === record.id);
    if (index < 0) state.records.push(validated); else state.records[index] = validated;
  }
  remove(id: string): void { this.state.records = this.state.records.filter(r => r.id !== id); }
}
