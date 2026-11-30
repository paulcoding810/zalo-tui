export function colorsOff(env: NodeJS.ProcessEnv): boolean {
  return !!env.NO_COLOR && !env.FORCE_COLOR;
}

export const NO_COLOR = colorsOff(process.env);

export function paint(color: string | undefined): string | undefined {
  return NO_COLOR ? undefined : color;
}

export function frame(focused: boolean): { borderStyle: "round" | "bold"; borderColor: string | undefined } {
  return { borderStyle: NO_COLOR && focused ? "bold" : "round", borderColor: paint(focused ? "cyan" : "gray") };
}
