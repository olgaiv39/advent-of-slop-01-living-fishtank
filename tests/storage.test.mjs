import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMarks } from '../src/drawing.ts';
import { saveSession } from '../src/save-session.ts';
import { initialSettings, offlineSeconds, readSave, recover, restoreFish, writeSave } from '../src/storage.ts';
import { STEP, advance, residents, world } from '../src/world.ts';

const savedAt=2000;
const fish={id:'fish-stored',name:'Amberwake',image:'data:image/png;base64,AAAA',
  marks:defaultMarks,trait:'curious',seed:42,x:800,y:550,memory:[.4],distance:700};
const experiment={experiment:'remember',seed:4217,elapsed:20,runs:[{label:'pond',trials:1,discoveries:1,mean:3}]};
const existing=()=>recover({version:1,savedAt,fish:[fish],settings:{...initialSettings,lang:'pl'},experiments:[experiment]});
const spin=()=>new Promise(resolve=>setImmediate(resolve));

function indexedDBFixture(t,stored){
  const before=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
  const state={stored,requests:[],connections:[],reads:0,writes:0,manual:false,throwOpen:false,
    failRead:null,failWrite:false,failCheck:false,throwPut:false,transactions:[]};
  let tail=Promise.resolve();
  function connect(){
    const connection={
      closes:0,
      close(){this.closes++;},
      transaction(store,mode){
        assert.equal(store,'records');
        let finish, active=false, pending, put=false, aborted=false;
        const previous=tail;
        tail=new Promise(resolve=>{finish=resolve;});
        const receipt={mode,operations:[]};
        state.transactions.push(receipt);
        const tx={
          abort(){aborted=true;},
          objectStore(name){
            assert.equal(name,'records');
            return {
              openCursor(key){
                assert.equal(key,'pond');
                receipt.operations.push('read');
                if(mode==='readonly')state.reads++;
                const request={};
                void previous.then(()=>{
                  try{
                    if((mode==='readonly'&&state.failRead==='request')||(mode==='readwrite'&&state.failCheck)){
                      request.error=Error('Fixture read request failed');
                      request.onerror?.();
                      tx.onerror?.();
                      tx.onabort?.();
                      return;
                    }
                    request.result=state.stored===undefined?null:{value:structuredClone(state.stored)};
                    if(mode==='readonly'&&state.failRead==='abort'){tx.onabort();return;}
                    active=true;
                    request.onsuccess?.();
                    active=false;
                    if(aborted){tx.onabort();return;}
                    if(put){
                      if(state.failWrite===true||state.failWrite===state.writes){tx.onabort();return;}
                      state.stored=pending;
                    }
                    tx.oncomplete();
                  }finally{finish();}
                });
                return request;
              },
              put(value,key){
                assert.equal(mode,'readwrite');assert.equal(key,'pond');
                assert(active,'write must use the active cursor transaction');
                receipt.operations.push('write');
                state.writes++;
                if(state.throwPut)throw Error('Fixture write rejected');
                pending=structuredClone(value);put=true;
              },
            };
          },
        };
        return tx;
      },
    };
    state.connections.push(connection);
    return connection;
  }
  Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{open(name,version){
    assert.equal(name,'after-hours-aquarium');assert.equal(version,undefined);
    const request={
      succeed(){this.result=connect();this.onsuccess();return this.result;},
      fail(){this.error=Error('Fixture open failed');this.onerror();},
      block(){this.onblocked();},
    };
    state.requests.push(request);
    if(state.throwOpen)throw Error('Fixture open threw');
    if(!state.manual)queueMicrotask(()=>request.succeed());
    return request;
  }}});
  t.after(()=>{
    for(const connection of state.connections)connection.onclose?.();
    if(before)Object.defineProperty(globalThis,'indexedDB',before);
    else delete globalThis.indexedDB;
  });
  return state;
}

test('concurrent reads share the initial open and reuse the successful connection',async t=>{
  const db=indexedDBFixture(t,existing());db.manual=true;
  const first=readSave(),second=readSave();
  assert.equal(db.requests.length,1);
  db.requests[0].succeed();
  const expected={kind:'saved',save:existing(),identity:{legacy:existing()}};
  assert.deepEqual(await Promise.all([first,second]),[expected,expected]);
  assert.deepEqual(await readSave(),expected);
  assert.equal(db.requests.length,1);
  assert.equal(db.reads,3);
});

test('a synchronous open exception can be retried on the same page',async t=>{
  const db=indexedDBFixture(t);db.throwOpen=true;
  assert.deepEqual(await readSave(),{kind:'open-failed'});
  db.throwOpen=false;
  assert.deepEqual(await readSave(),{kind:'empty',identity:null});
  assert.equal(db.requests.length,2);
});

test('an asynchronous request error invalidates the opening promise',async t=>{
  const db=indexedDBFixture(t);db.manual=true;
  const pending=readSave();
  db.requests[0].fail();
  assert.deepEqual(await pending,{kind:'open-failed'});
  db.manual=false;
  assert.deepEqual(await readSave(),{kind:'empty',identity:null});
  assert.equal(db.requests.length,2);
});

test('blocked opens can retry, and obsolete error, upgrade, and success events cannot damage the replacement',async t=>{
  const db=indexedDBFixture(t);db.manual=true;
  const first=readSave(),old=db.requests[0];
  old.block();
  assert.deepEqual(await first,{kind:'blocked'});
  const retry=readSave();
  const next=db.requests[1].succeed();
  assert.deepEqual(await retry,{kind:'empty',identity:null});
  old.fail();
  let aborted=0;
  old.transaction={abort(){aborted++;}};
  old.onupgradeneeded();
  const stale=old.succeed();
  assert.equal(aborted,1);
  assert.equal(stale.closes,1);
  assert.deepEqual(await readSave(),{kind:'empty',identity:null});
  assert.equal(next.closes,0);
  assert.equal(db.requests.length,2);
});

test('versionchange closes the cached connection and an unexpected close also invalidates it',async t=>{
  const db=indexedDBFixture(t);
  await readSave();
  const first=db.connections[0];first.onversionchange();
  assert.equal(first.closes,1);
  await readSave();
  first.onclose(); // An obsolete notification must not invalidate the current connection.
  await readSave();
  assert.equal(db.requests.length,2);
  db.connections[1].onclose();
  assert.deepEqual(await readSave(),{kind:'empty',identity:null});
  assert.equal(db.requests.length,3);
});

test('a present record with no usable save data still reports a record and keeps existing normalization',async t=>{
  indexedDBFixture(t,null);
  assert.deepEqual(await readSave(),{kind:'saved',save:recover(null),identity:{legacy:null}});
});

function aquarium(prepare=async original=>original.fish.map(restoreFish)){
  const pond=world(residents());
  const feedback=[];
  let save={version:1,savedAt:10_000,fish:[],settings:{...initialSettings},experiments:[]},restores=0;
  const session=saveSession({
    snapshot:()=>structuredClone(save),
    prepare,
    apply:(original,prepared)=>{
      restores++;save=structuredClone(original);
      pond.fish.push(...prepared);
      const ticks=Math.floor(offlineSeconds(original.savedAt,10_000)/STEP);
      for(let i=0;i<ticks;i++)advance(pond);
    },
    feedback:(status,success)=>feedback.push({...status,success}),
  });
  return {
    ...session,pond,feedback,get save(){return save;},get restores(){return restores;},
    edit(changes){save={...save,...changes};session.schedule();},
  };
}

for(const fault of ['open','request','abort']){
  test(`an initial ${fault} failure preserves the save across startup, periodic and visibility requests`,async t=>{
    const original=existing(),db=indexedDBFixture(t,original);
    const app=aquarium();
    db.manual=fault==='open';db.failRead=fault==='open'?null:fault;
    const startup=app.retry();
    app.schedule(false);
    if(fault==='open')db.requests[0].fail();
    await startup;
    app.schedule(false);
    await spin();
    assert.equal(app.feedback.at(-1).warning,fault==='open'?'storageUnavailable':'storageReadFailed');
    assert.equal(db.writes,0);assert.deepEqual(db.stored,original);

    db.manual=false;db.failRead=null;
    await app.retry();
    await app.retry();
    assert.equal(app.restores,1);
    assert.deepEqual(app.pond.fish.filter(f=>!f.species).map(f=>f.id),[fish.id]);
    assert.deepEqual(app.save.experiments,[experiment]);
    assert.equal(app.pond.ticks,Math.floor(8/STEP));
    assert.equal(app.feedback.at(-1).success,'storageRecovered');
    assert.deepEqual(db.stored,original);

    app.edit({settings:{...app.save.settings,time:'midnight'}});
    await spin();
    assert.equal(db.writes,1);
    assert.deepEqual(db.stored.experiments,[experiment]);
    assert.deepEqual(db.stored.fish.map(f=>f.id),[fish.id]);
  });
}

test('a confirmed empty database allows saving edits queued during startup',async t=>{
  const db=indexedDBFixture(t);db.manual=true;
  const app=aquarium(),settings={...initialSettings,lang:'pl'};
  const startup=app.retry();
  app.edit({settings});
  assert.equal(db.writes,0);
  db.requests[0].succeed();
  await startup;
  assert.equal(db.writes,1);assert.deepEqual(db.stored.settings,settings);
  assert.equal(app.restores,0);
});

test('an edit while saved artwork is being prepared prevents automatic replacement',async t=>{
  const original=existing(),db=indexedDBFixture(t,original);
  let finish;
  const app=aquarium(save=>new Promise(resolve=>{finish=()=>resolve(save.fish.map(restoreFish));}));
  const startup=app.retry();
  await spin();
  assert.equal(typeof finish,'function');
  app.edit({settings:{...initialSettings,speed:2}});
  finish();
  await startup;
  assert.equal(app.feedback.at(-1).warning,'storageConflict');
  assert.equal(app.save.settings.speed,2);
  assert.equal(app.restores,0);
  assert.equal(db.writes,0);
  assert.deepEqual(db.stored,original);
});

for(const restore of [true,false]){
  test(`existing progress and outage edits stay separate until the user chooses to ${restore?'restore':'replace'}`,async t=>{
    const original=existing(),db=indexedDBFixture(t,original);
    db.throwOpen=true;
    const app=aquarium(),local={...original.fish[0],id:'fish-just-drawn',name:'New drawing'};
    await app.retry();
    app.edit({fish:[local],experiments:[{...experiment,elapsed:45}]});
    assert.equal(app.feedback.at(-1).unsaved,true);
    db.throwOpen=false;
    await app.retry();
    assert.equal(app.feedback.at(-1).warning,'storageConflict');
    app.schedule(false);
    await spin();
    assert.deepEqual(app.save.fish,[local]);
    assert.deepEqual(db.stored,original);
    assert.equal(db.writes,0);assert.equal(app.restores,0);

    app.choose(restore);
    await spin();
    app.choose(!restore);
    assert.equal(app.restores,restore?1:0);
    assert.deepEqual(app.save.fish,restore?original.fish:[local]);
    assert.deepEqual(app.save.experiments,restore?original.experiments:[{...experiment,elapsed:45}]);
    assert.deepEqual(db.stored.fish,restore?original.fish:[local]);
    assert.equal(db.writes,restore?0:1);
    assert.equal(app.feedback.at(-1).success,restore?'storageRecovered':'storageSaved');
  });
}

test('a failed write is reported, and a manual retry persists the latest changes once',async t=>{
  const db=indexedDBFixture(t,existing());
  const app=aquarium();await app.retry();
  db.failWrite=true;
  app.edit({settings:{...app.save.settings,quality:'low'}});
  await spin();
  assert.equal(app.feedback.at(-1).warning,'storageWriteFailed');
  assert.equal(app.feedback.at(-1).success,undefined);
  assert.equal(db.stored.settings.quality,'auto');
  app.edit({settings:{...app.save.settings,speed:4}});
  app.schedule(false);app.schedule(false);
  await spin();
  assert.equal(db.writes,1);
  await app.retry();
  assert.equal(app.feedback.at(-1).warning,'storageWriteFailed');
  assert.equal(app.feedback.at(-1).success,undefined);
  db.failWrite=false;
  await app.retry();
  assert.equal(db.writes,3);
  assert.equal(app.feedback.at(-1).success,'storageSaved');
  assert.equal(db.stored.settings.quality,'low');
  assert.equal(db.stored.settings.speed,4);
});

test('a successful retry of an older snapshot does not report newer changes as saved',async t=>{
  const db=indexedDBFixture(t,existing());
  const app=aquarium();await app.retry();
  db.failWrite=1;
  app.edit({settings:{...app.save.settings,speed:2}});
  await spin();

  db.failWrite=3;
  const retry=app.retry();
  app.edit({settings:{...app.save.settings,speed:4}});
  await retry;
  await spin();
  assert.equal(db.writes,3);
  assert.equal(db.stored.settings.speed,2);
  assert.equal(app.feedback.at(-1).warning,'storageWriteFailed');
  assert.ok(app.feedback.every(status=>status.success!=='storageSaved'));
});

test('two overlapping writers share a legacy expectation and only one transaction commits',async t=>{
  const original=existing(),db=indexedDBFixture(t,original);
  const {identity}=await readSave();
  const first={...original,settings:{...original.settings,speed:2}};
  const second={...original,settings:{...original.settings,quality:'low'}};
  const [won,lost]=await Promise.all([writeSave(first,identity),writeSave(second,identity)]);
  assert.equal(won.kind,'written');
  assert.equal(lost.kind,'conflict');
  assert.deepEqual(lost.record.identity,won.identity);
  assert.deepEqual(db.stored.settings,first.settings);
  assert.deepEqual(db.transactions.slice(-2).map(tx=>tx.operations),[['read','write'],['read']]);
});

test('legacy comparison uses the whole observed value even with identical timestamps',async t=>{
  const original=existing(),db=indexedDBFixture(t,original);
  const {identity}=await readSave();
  db.stored={...original,extra:'a newer legacy writer changed this record'};
  assert.equal((await writeSave(original,identity)).kind,'conflict');
  assert.equal(db.writes,0);
  assert.equal(db.stored.extra,'a newer legacy writer changed this record');
});

test('a stale delayed visibility save cannot recreate a deleted aquarium',async t=>{
  const db=indexedDBFixture(t,existing()),app=aquarium();
  await app.retry();
  db.stored=undefined;
  app.schedule(false);
  await spin();
  assert.equal(app.feedback.at(-1).warning,'storageDeleted');
  assert.equal(app.restores,1);
  assert.equal(db.stored,undefined);
  await app.choose(false);
  assert.equal(db.writes,1);
  assert.equal(app.restores,1);
  assert.equal(db.stored.fish[0].id,fish.id);
});

test('replacement rechecks reviewed identity after another writer deletes and recreates the save',async t=>{
  const db=indexedDBFixture(t,existing()),app=aquarium(),second=aquarium();
  await Promise.all([app.retry(),second.retry()]);
  second.edit({settings:{...second.save.settings,speed:2}});await spin();
  app.edit({settings:{...app.save.settings,quality:'low'}});await spin();
  const reviewed=db.stored.revision;
  assert.equal(app.feedback.at(-1).warning,'storageChanged');
  db.stored=undefined;
  const fresh=aquarium();await fresh.retry();
  fresh.edit({settings:{...fresh.save.settings,speed:4}});await spin();
  assert.notEqual(db.stored.revision,reviewed);
  await app.choose(false);
  assert.equal(db.stored.settings.speed,4);
  assert.equal(app.save.settings.quality,'low');
  assert.equal(app.feedback.at(-1).warning,'storageChanged');
  await app.choose(false);
  assert.equal(db.stored.settings.quality,'low');
});

test('transaction check failures, synchronous rejections and connection invalidation allow retry without replaying startup',async t=>{
  const db=indexedDBFixture(t,existing()),app=aquarium();
  await app.retry();
  db.failCheck=true;
  app.edit({settings:{...app.save.settings,speed:4}});
  await spin();
  assert.equal(db.writes,0);
  assert.equal(app.feedback.at(-1).warning,'storageWriteFailed');
  db.failCheck=false;db.throwPut=true;
  await app.retry();
  assert.equal(db.stored.settings.speed,1);
  assert.equal(app.feedback.at(-1).warning,'storageWriteFailed');
  db.throwPut=false;
  db.connections[0].onversionchange();
  await app.retry();
  assert.equal(db.requests.length,2);
  assert.equal(db.stored.settings.speed,4);
  assert.equal(app.restores,1);
  assert.equal(app.pond.ticks,Math.floor(8/STEP));
});

test('restoring a newly reviewed record applies offline simulation once even with overlapping clicks',async t=>{
  const db=indexedDBFixture(t,existing()),app=aquarium(),second=aquarium();
  await Promise.all([app.retry(),second.retry()]);
  second.edit({savedAt:9000,settings:{...second.save.settings,speed:2}});await spin();
  app.schedule(false);await spin();
  assert.equal(app.feedback.at(-1).warning,'storageChanged');
  await Promise.all([app.choose(true),app.choose(true),app.retry()]);
  assert.equal(app.restores,2);
  assert.equal(app.pond.ticks,Math.floor(8/STEP)+Math.floor(1/STEP));
  assert.equal(app.save.settings.speed,2);
  assert.equal(db.writes,1);
});
