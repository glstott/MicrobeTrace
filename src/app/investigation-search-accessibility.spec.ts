import { MicrobeTraceNextHomeComponent } from './microbe-trace-next-plugin.component';
describe('Accessible investigation selection search',()=>{
  let component:any,root:HTMLElement;
  beforeEach(()=>{
    root=document.createElement('div');root.innerHTML='<input id="search"><ul id="search-results"></ul>';document.body.append(root);
    component=Object.create(MicrobeTraceNextHomeComponent.prototype);
    Object.assign(component,{searchText:'',cdref:{markForCheck:()=>{}},commonService:{session:{data:{nodes:[{_id:'A',label:'A(1)',selected:true},{_id:'B',label:'A1',selected:false},{_id:'C',label:'病例 & <test>',selected:false}],nodeFilteredValues:[{_id:'A',selected:true}]},style:{widgets:{'search-field':'label'}}}}});
  });
  afterEach(()=>root.remove());
  it('explains invalid regular expressions and preserves current and filtered selection',()=>{
    component.searchText='[';const before=JSON.stringify(component.commonService.session.data);component.onSearch();
    expect(component.searchError).toContain('Invalid search');expect(JSON.stringify(component.commonService.session.data)).toBe(before);
    component.searchText='A';component.onSearch();expect(component.searchError).toBe('');
  });
  it('offers native literal-value buttons and selects punctuation/Unicode without evaluating markup',()=>{
    component.searchText='A';component.onSearch();
    const button=Array.from(root.querySelectorAll('button')).find(b=>b.textContent==='A(1)')!;button.click();
    expect(component.commonService.session.data.nodes.map(n=>n.selected)).toEqual([true,false,false]);expect(document.activeElement!.id).toBe('search');
    component.searchText='病例';component.onSearch();expect(root.querySelector('test')).toBeNull();expect(root.querySelector('button')!.textContent).toBe('病例 & <test>');root.querySelector('button')!.click();
    expect(component.commonService.session.data.nodes.map(n=>n.selected)).toEqual([false,false,true]);expect(root.querySelectorAll('li').length).toBe(0);
  });
});
