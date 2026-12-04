export type Attachment = {id:string; owner:string; name:string; size:number};
let opening:Promise<IDBDatabase> | undefined;
function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open("intro-resume-evidence",1);
      req.onupgradeneeded=()=>{
        const store=req.result.createObjectStore("metadata",{keyPath:"id"});
        store.createIndex("by-entry","owner");
        req.result.createObjectStore("files");
      };
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>{db.close(); opening=undefined;};
        resolve(db);
      };
      req.onerror=()=>reject(req.error);
    }).catch(error=>{opening=undefined; throw error;});
  }
  return opening;
}
function value<T>(request:IDBRequest<T>) {
  return new Promise<T>((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function finished(tx:IDBTransaction) {
  return new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error || new Error("File transaction aborted"));
  });
}
export async function listFiles(owner:string):Promise<Attachment[]> {
  const db=await database();
  return value(db.transaction("metadata").objectStore("metadata").index("by-entry").getAll(owner));
}
export async function saveFiles(owner:string, files:File[]) {
  const db=await database();
  const tx=db.transaction(["metadata","files"],"readwrite");
  const done=finished(tx);
  for (const file of files) {
    const id=crypto.randomUUID();
    tx.objectStore("metadata").put({id,owner,name:file.name,size:file.size});
    tx.objectStore("files").put(file,id);
  }
  await done;
}
export async function getFile(id:string):Promise<File|undefined> {
  const db=await database();
  return value(db.transaction("files").objectStore("files").get(id));
}
export async function removeFiles(owner:string, id?:string) {
  const db=await database();
  const tx=db.transaction(["metadata","files"],"readwrite");
  const done=finished(tx);
  const cursor=tx.objectStore("metadata").index("by-entry").openKeyCursor(owner);
  cursor.onsuccess=()=>{
    const row=cursor.result;
    if (!row) return;
    if (!id || row.primaryKey===id) {
      tx.objectStore("metadata").delete(row.primaryKey);
      tx.objectStore("files").delete(row.primaryKey);
    }
    row.continue();
  };
  await done;
}
