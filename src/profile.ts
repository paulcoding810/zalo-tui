export type ProfileArg = { name: string | null; error?: "missing" | "invalid" };

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export function profileArg(argv: string[]): ProfileArg {
  const i = argv.findIndex((a) => a === "--profile" || a.startsWith("--profile="));
  if (i === -1) return { name: null };
  const arg = argv[i]!;
  const value = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : argv[i + 1];
  if (!value || value.startsWith("-")) return { name: null, error: "missing" };
  return NAME.test(value) ? { name: value } : { name: null, error: "invalid" };
}
