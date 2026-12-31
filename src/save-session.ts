import { readSave, writeSave, type Save, type SaveRecord } from './storage.ts';

const readWarnings={
  'open-failed':'storageUnavailable',
  'read-failed':'storageReadFailed',
  blocked:'storageBlocked',
} as const;
type Warning=(typeof readWarnings)[keyof typeof readWarnings]|
  'storageConflict'|'storageChanged'|'storageDeleted'|'storageWriteFailed';
type Success='storageRecovered'|'storageSaved';
export type SaveStatus={warning:Warning|null;unsaved:boolean;busy:boolean};

export function saveSession<T>({snapshot,prepare,apply,feedback}:{
  snapshot:()=>Save;
  prepare:(save:Save)=>Promise<T>;
  apply:(save:Save,prepared:T)=>void;
  feedback:(status:SaveStatus,success?:Success)=>void;
}){
  let expected:SaveRecord['identity']|undefined;
  let reading=false, writing=false, edited=false, queued=false;
  let warning:Warning|null=null;
  let conflict:SaveRecord|undefined;
  const report=(success?:Success)=>feedback({
    warning,unsaved:edited||queued||!!conflict,busy:reading||writing,
  },success);

  async function store(retry=false){
    if(expected===undefined||conflict||!queued||writing||(warning==='storageWriteFailed'&&!retry))return;
    writing=true;queued=false;
    if(retry)report();
    try{
      const result=await writeSave(snapshot(),expected);
      if(result.kind==='written'){
        expected=result.identity;
        warning=null;
      }else{
        conflict=result.record;
        warning=conflict.kind==='empty'?'storageDeleted':'storageChanged';
      }
    }catch{
      warning='storageWriteFailed';queued=true;
    }finally{writing=false;}
    if(warning)report();
    else if(queued)void store(retry);
    else if(retry)report('storageSaved');
  }

  function schedule(edit=true){
    if(expected===undefined){
      // Visibility and periodic saves must never stand in for a successful initial read.
      if(edit&&!edited){edited=true;if(warning)report();}
      return;
    }
    queued=true;
    void store();
  }

  async function retry(){
    if(reading||conflict)return;
    if(expected!==undefined){await store(true);return;}
    const recovering=warning!==null;
    let success:Success|undefined;
    reading=true;
    if(recovering)report();
    try{
      const result=await readSave();
      if(result.kind==='saved'){
        const prepared=await prepare(result.save);
        if(edited){conflict=result;warning='storageConflict';return;}
        apply(result.save,prepared);
      }else if(result.kind==='empty'){
        queued=edited;
      }else{
        warning=readWarnings[result.kind];return;
      }
      expected=result.identity;edited=false;warning=null;
      if(recovering)success='storageRecovered';
    }catch{warning='storageReadFailed';}
    finally{reading=false;report(success);}
    if(queued)await store();
  }

  async function choose(useSaved:boolean){
    if(!conflict||reading)return;
    const reviewed=conflict;
    if(useSaved){
      if(reviewed.kind==='empty')return;
      reading=true;report();
      try{
        const prepared=await prepare(reviewed.save);
        apply(reviewed.save,prepared);
        expected=reviewed.identity;conflict=undefined;warning=null;edited=false;queued=false;
      }catch{
        expected=undefined;conflict=undefined;edited=true;warning='storageReadFailed';
      }finally{reading=false;}
      report(warning?undefined:'storageRecovered');
      return;
    }
    expected=reviewed.identity;conflict=undefined;edited=false;warning=null;
    queued=true;await store(true);
  }

  return {schedule,retry,choose};
}
