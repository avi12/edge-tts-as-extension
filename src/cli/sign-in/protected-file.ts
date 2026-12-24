import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Windows seals data to the signed-in user with DPAPI, so a copied file is no use on another account or
// machine. Run through PowerShell: the text goes in on stdin and the result comes out on stdout, so
// nothing of it reaches a command line
// https://learn.microsoft.com/dotnet/api/system.security.cryptography.protecteddata
const PROTECT_SCRIPT = `
Add-Type -AssemblyName System.Security
$bytes = [Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd())
$sealed = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
[Console]::Out.Write([Convert]::ToBase64String($sealed))
`;

const UNPROTECT_SCRIPT = `
Add-Type -AssemblyName System.Security
$sealed = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$bytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed, $null, 'CurrentUser')
[Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))
`;

function runPowerShell({ script, input }: { script: string; input: string }) {
  if (process.platform !== "win32") {
    throw new Error("Keeping a sign-in safe needs Windows (DPAPI) - on another system there is no store for it yet");
  }

  return execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    input,
    encoding: "utf8"
  });
}

export async function writeProtectedFile({ file, text }: { file: string; text: string }) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(
    file,
    runPowerShell({
      script: PROTECT_SCRIPT,
      input: text
    })
  );
}

export async function readProtectedFile(file: string) {
  return runPowerShell({
    script: UNPROTECT_SCRIPT,
    input: await readFile(file, "utf8")
  });
}
