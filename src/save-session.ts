import { readSave, writeSave, type Save } from './storage.ts';

const readWarnings={
  'open-failed':'storageUnavailable',
  'read-failed':'storageReadFailed',
  blocked:'storageBlocked',
} as const;
type Warning=(typeof readWarnings)[keyof typeof readWarnings]|'storageConflict'|'storageWriteFailed';
type Success='storageRecovered'|'storageSaved';
export type SaveStatus={warning:Warning|null;unsaved:boolean;busy:boolean};

export function saveSession<T>({snapshot,prepare,apply,feedback}:{
  snapshot:()=>Save;
  prepare:(save:Save)=>Promise<T>;
  apply:(save:Save,prepared:T)=>void;
  feedback:(status:SaveStatus,success?:Success)=>void;
}){
  let ready=false, reading=false, writing=false, edited=false, queued=false;
  let warning:Warning|null=null;
  let conflict:{save:Save;prepared:T}|undefined;
  const report=(success?:Success)=>feedback({
    warning,unsaved:(!ready&&edited)||warning==='storageWriteFailed',busy:reading||writing,
  },success);

  async function store(retry=false){
    if(!ready||!queued||writing||(warning==='storageWriteFailed'&&!retry))return;
    writing=true;queued=false;
    if(retry)report();
    try{
      await writeSave(snapshot());
      warning=null;
    }catch{
      warning='storageWriteFailed';queued=true;
    }finally{writing=false;}
    if(warning)report();
    else if(queued)void store(retry);
    else if(retry)report('storageSaved');
  }

  function schedule(edit=true){
    if(!ready){
      // Visibility and periodic saves must never stand in for a successful initial read.
      if(edit&&!edited){edited=true;if(warning)report();}
      return;
    }
    queued=true;
    void store();
  }

  async function retry(){
    if(ready){await store(true);return;}
    if(reading||conflict)return;
    const recovering=warning!==null;
    let success:Success|undefined;
    reading=true;
    if(recovering)report();
    try{
      const result=await readSave();
      if(result.kind==='saved'){
        const prepared=await prepare(result.save);
        if(edited){conflict={save:result.save,prepared};warning='storageConflict';return;}
        apply(result.save,prepared);
      }else if(result.kind==='empty'){
        queued=edited;
      }else{
        warning=readWarnings[result.kind];return;
      }
      ready=true;warning=null;
      if(recovering)success='storageRecovered';
    }catch{warning='storageReadFailed';}
    finally{reading=false;report(success);}
    if(queued)await store();
  }

  function choose(useSaved:boolean){
    if(!conflict)return;
    const {save,prepared}=conflict;
    if(useSaved)apply(save,prepared);
    conflict=undefined;ready=true;warning=null;
    if(useSaved)report('storageRecovered');
    else{queued=true;void store(true);}
  }

  return {schedule,retry,choose};
}
