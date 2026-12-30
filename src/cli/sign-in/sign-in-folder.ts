import { homedir } from "node:os";
import path from "node:path";

// Everything a sign-in leaves on this machine. Deleting the folder signs out
export const SIGN_IN_FOLDER = path.join(homedir(), ".reverse-engineer-edge-tts");
