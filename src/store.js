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
