import { type SocketData, socketDataSchema } from "./messages";

// The part of a WebSocket the client uses, so a test can stand in for the service without one
export interface SpeechSocket {
  onOpen: (handler: () => void) => void;
  onMessage: (handler: (data: SocketData) => void) => void;
  onError: (handler: () => void) => void;
  onClose: (handler: (code: number) => void) => void;
  send: (message: string) => void;
  close: () => void;
}

// Packets arrive as an ArrayBuffer rather than a Blob, which is read asynchronously
// https://developer.mozilla.org/docs/Web/API/WebSocket/binaryType
export function toSpeechSocket(socket: WebSocket) {
  socket.binaryType = "arraybuffer";
  const speechSocket: SpeechSocket = {
    onOpen: handler => socket.addEventListener("open", () => handler()),
    onMessage: handler => socket.addEventListener("message", event => handler(socketDataSchema.parse(event.data))),
    onError: handler => socket.addEventListener("error", () => handler()),
    onClose: handler => socket.addEventListener("close", event => handler(event.code)),
    send: message => socket.send(message),
    close: () => socket.close()
  };
  return speechSocket;
}
