import { getErrorMessage } from "@/lib/errors";

export async function runCli(main: () => Promise<void>) {
  try {
    await main();
  } catch (error) {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
  }
}
