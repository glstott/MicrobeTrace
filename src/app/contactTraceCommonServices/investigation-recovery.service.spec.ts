import { InvestigationRecoveryService } from './investigation-recovery.service';
describe('Investigation recovery', () => {
  it('retains a bounded last-in-first-out history per investigation without adding persisted properties', () => {
    const recovery=new InvestigationRecoveryService(), session={}, other={}, restored:number[]=[];
    for(let i=0;i<12;i++)recovery.remember(session,{label:String(i),inputs:i%2===0,restore:()=>restored.push(i)});
    expect(recovery.label(other)).toBe('');expect(recovery.undo(other)).toEqual({});
    for(let i=11;i>=2;i--)expect(recovery.undo(session)).toEqual({label:String(i),inputs:i%2===0});
    expect(restored).toEqual([11,10,9,8,7,6,5,4,3,2]);expect(recovery.label(session)).toBe('');expect(session).toEqual({});
  });
  it('retains a recovery action when its required input has disappeared', () => {
    const recovery=new InvestigationRecoveryService(),session={},restore=jasmine.createSpy('restore');let missing=true;
    recovery.remember(session,{label:'cohort deletion',inputs:true,restore,validate:()=>missing?'Member no longer loaded':undefined});
    expect(recovery.undo(session).error).toContain('Member');expect(restore).not.toHaveBeenCalled();expect(recovery.label(session)).toBe('cohort deletion');
    missing=false;expect(recovery.undo(session).inputs).toBeTrue();expect(restore).toHaveBeenCalledTimes(1);
  });
});
