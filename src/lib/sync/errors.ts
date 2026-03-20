export class SyncAlreadyRunningError extends Error {
  constructor(syncKey: string) {
    super(`A sync run is already in progress for ${syncKey}.`);
    this.name = "SyncAlreadyRunningError";
  }
}
