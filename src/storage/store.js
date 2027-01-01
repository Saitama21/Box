/** Local-only versioned persistence. No server, fallback reset or external dependencies. */
import { defaultState, validateState } from '../finance/model.js';
export const STORAGE_KEY = 'capital:state:v1';
const MAX_IMPORT_CHARS = 20_000_000;

export function exportJSON(state) {
  return JSON.stringify(validateState(state), null, 2);
}
export function importJSON(text) {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_CHARS) throw new Error('Резервная копия слишком велика или имеет неверный формат');
  let value;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Не удалось прочитать JSON-файл'); }
  return validateState(value);
}
export function loadState(storage = globalThis.localStorage) {
  if (!storage) throw new Error('Локальное хранилище недоступно');
  const data = storage.getItem(STORAGE_KEY);
  if (data === null) return defaultState();
  // A damaged copy is never overwritten as a side effect of opening the app.
  return importJSON(data);
}
export function saveState(state, storage = globalThis.localStorage) {
  if (!storage) throw new Error('Локальное хранилище недоступно');
  const validated = validateState(state);
  try { storage.setItem(STORAGE_KEY, JSON.stringify(validated)); }
  catch { throw new Error('Не удалось сохранить данные. Проверьте доступное место в хранилище и создайте резервную копию.'); }
  return validated;
}
export function resetState(storage = globalThis.localStorage) {
  // Do not clear unrelated origin storage or the old Box application's data.
  return saveState(defaultState(), storage);
}
