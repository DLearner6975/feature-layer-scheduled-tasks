type LogLevel = "info" | "error";

function writeLog(level: LogLevel, event: string, data: Record<string, unknown>) {
  const payload = {
    level,
    scope: "data-sync",
    event,
    timestamp: new Date().toISOString(),
    ...data,
  };

  const line = JSON.stringify(payload);

  if (level === "error") {
    console.error(line);
    return;
  }

  console.info(line);
}

export function logInfo(event: string, data: Record<string, unknown> = {}) {
  writeLog("info", event, data);
}

export function logError(event: string, data: Record<string, unknown> = {}) {
  writeLog("error", event, data);
}
