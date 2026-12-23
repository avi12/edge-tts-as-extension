// The names the browser gives the DOMExceptions we recover from
// https://webidl.spec.whatwg.org/#idl-DOMException-error-names
export enum DomExceptionName {
  // Setting src runs the media element load algorithm, which rejects the play promise still in flight with
  // this name - an interruption, not a failure to report
  // https://html.spec.whatwg.org/multipage/media.html#media-load-algorithm
  ABORT = "AbortError",
  // What appendBuffer throws when "the buffer is full, and no more data can be appended"
  // https://developer.mozilla.org/docs/Web/API/SourceBuffer/appendBuffer
  QUOTA_EXCEEDED = "QuotaExceededError"
}

export function isDomException({ error, name }: { error: unknown; name: DomExceptionName }) {
  return error instanceof DOMException && error.name === name;
}

export function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
