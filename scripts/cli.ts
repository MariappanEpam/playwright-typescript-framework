/** Small argument helpers shared by the story/tracker scripts. */
export function parseArgs(argv = process.argv.slice(2)) {
  const positional = argv.filter((a) => !a.startsWith('--'));
  const option = (name: string) => {
    const prefix = `--${name}=`;
    return argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) || undefined;
  };
  const flag = (name: string) => argv.includes(`--${name}`);
  return { positional, option, flag };
}

export function run(main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
