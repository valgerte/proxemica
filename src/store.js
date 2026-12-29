export { defaults } from "./sample-data.js";
let opening;
function open() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open("proxemica", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("samples", { keyPath: "id" });
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => { database.close(); opening = undefined; };
      resolve(database);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => { opening = undefined; throw error; });
  return opening;
}
async function transaction(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("samples", mode);
    const result = action(tx.objectStore("samples"));
    tx.oncomplete = () => resolve(result.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("storage transaction aborted"));
  });
}
export const all = () => transaction("readonly", (store) => store.getAll());
export const put = (value) => transaction("readwrite", (store) => store.put(value));
export const remove = (id) => transaction("readwrite", (store) => store.delete(id));
export const clear = () => transaction("readwrite", store => store.clear());
// Capacity check inside the same IndexedDB transaction, including another tab.
export async function insert(value, max = 6) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("samples", "readwrite");
    const store = tx.objectStore("samples");
    let full = false;
    const request = store.getAll();
    request.onsuccess = () => {
      const current = request.result;
      if (current.length >= max) { full = true; tx.abort(); return; }
      const used = new Set(current.map(sample => sample.part));
      if (used.has(value.part)) { value.part = Array.from({length:max},(_,i)=>i).find(i=>!used.has(i)); value.label = "След " + (value.part + 1); }
      store.add(value);
    };
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(new Error(full ? "Все следы собраны" : "storage aborted"));
  });
}

// Edits never recreate a trace deleted by an expired session or another tab.
export async function update(value) {
  const db = await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("samples","readwrite"), store=tx.objectStore("samples");
    const request=store.get(value.id);
    request.onsuccess=()=>{if(request.result) store.put(value);};
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error || new Error("storage aborted"));
  });
}
