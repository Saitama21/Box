const VERSION = '0.1.0';
const ROOT = new URL('../../', import.meta.url);
const SW_URL = new URL('sw.js', ROOT).href;

function cacheStatus(controller) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    let timer;
    const finish = (fn, value) => {
      clearTimeout(timer);
      channel.port1.close();
      fn(value);
    };
    channel.port1.onmessage = ({data}) => finish(resolve, data);
    channel.port1.onmessageerror = () => finish(reject, Error('Ошибка ответа'));
    timer = setTimeout(() => finish(reject, Error('Не получен ответ кэша')), 3500);
    try {
      controller.postMessage({type:'CAPITAL_CACHE_STATUS'}, [channel.port2]);
    } catch (error) {
      finish(reject, error);
    }
  });
}

/** Calls callback only with measured cache/controller state. Returns a re-check function. */
export function initOffline(callback) {
  let serial = 0;
  const report = (ready, message) => callback({ready,message});
  const supported = 'serviceWorker' in navigator && window.isSecureContext;
  if (!supported) {
    report(false, 'Для офлайн-режима нужен HTTPS или localhost');
    return () => {};
  }
  const sw = navigator.serviceWorker;
  const check = async () => {
    const number = ++serial;
    const controller = sw.controller;
    if (!controller || controller.scriptURL !== SW_URL || controller.state !== 'activated') {
      if (number === serial) report(false, 'Завершается кэширование…');
      return false;
    }
    try {
      const status = await cacheStatus(controller);
      if (number !== serial || sw.controller !== controller) return false;
      const ready = status?.type === 'CAPITAL_CACHE_STATUS' &&
        status.version === VERSION && status.scope === ROOT.href &&
        status.ready === true && Number.isInteger(status.total) && status.total > 0 &&
        Array.isArray(status.missing) && status.missing.length === 0;
      const updated = status?.type === 'CAPITAL_CACHE_STATUS' && status.scope === ROOT.href &&
        status.version !== VERSION && status.ready === true;
      report(ready, ready ? 'Офлайн готов' : updated ? 'Обновление готово. Перезапустите приложение.' : 'Офлайн ещё не готов');
      return ready;
    } catch (_) {
      if (number === serial) report(false, 'Офлайн-кэш не подтверждён');
      return false;
    }
  };
  report(false, 'Проверка офлайн…');
  sw.addEventListener('controllerchange', check);
  window.addEventListener('online', check);
  window.addEventListener('offline', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  (async () => {
    try {
      const registration = await sw.register(SW_URL, {scope:ROOT.href, updateViaCache:'none'});
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        // Never ping the outgoing controller while the replacement is installing
        // or waiting. It must be allowed to go idle before the replacement claims.
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') check();
          if (worker.state === 'redundant' && !sw.controller)
            report(false, 'Не удалось установить офлайн-кэш');
        });
      });
      // Registration initiates checking for updates (including from the old CNC shell).
      // An offline update failure must not hide a complete installed cache.
      await check();
      if (navigator.onLine) registration.update().catch(() => {});
      sw.ready.then(check).catch(() => {});
    } catch (_) {
      const ready = await check();
      if (!ready && !sw.controller) report(false,'Не удалось установить офлайн-кэш');
    }
  })();
  return check;
}
