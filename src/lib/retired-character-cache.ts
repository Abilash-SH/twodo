/** Preserve account-switch/erase cleanup for private avatar files cached by earlier releases. */
export async function clearRetiredCharacterCache(): Promise<void> {
  await new Promise<void>(resolve => {
    const request = indexedDB.open('twodo-people', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('m'); };
    request.onerror = () => resolve();
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('m')) { db.close(); resolve(); return; }
      const transaction = db.transaction('m', 'readwrite');
      transaction.objectStore('m').clear();
      const finish = () => { db.close(); resolve(); };
      transaction.oncomplete = finish;
      transaction.onerror = finish;
      transaction.onabort = finish;
    };
  }).catch(() => {});
}
