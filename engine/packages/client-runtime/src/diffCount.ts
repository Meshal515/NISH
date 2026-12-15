// Made on first use: the web app chooses its digits after this module has loaded.
let diffCountFormat: Intl.NumberFormat | undefined;

export function formatDiffCount(count: number): string {
  return (diffCountFormat ??= new Intl.NumberFormat()).format(count);
}
