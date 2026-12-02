const DATA_NAME = /^[a-z0-9_-]+$/;

export function createDataLoader({ load, onStatus, onData }) {
  const loads = new Map();
  return function loadData(name) {
    if (!DATA_NAME.test(String(name))) return Promise.reject(new Error(`loadData: bad name "${name}"`));
    if (!loads.has(name)) {
      onStatus(name, "loading");
      const request = Promise.resolve().then(() => load(name)).then((value) => {
        const data = value == null ? null : value;
        const status = data === null ? "unavailable" : "ready";
        onStatus(name, status);
        onData({ name, data, status, error: null });
        return data;
      }, (error) => {
        if (error?.status === 404) {
          onStatus(name, "unavailable");
          onData({ name, data: null, status: "unavailable", error: null });
          return null;
        }
        onStatus(name, "failed");
        onData({ name, data: null, status: "failed", error });
        throw error;
      });
      loads.set(name, request);
      request.catch(() => {});
    }
    return loads.get(name);
  };
}
