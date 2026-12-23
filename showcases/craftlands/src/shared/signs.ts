/** Signposts: what may be written on one. Authority-neutral. */

export const SIGN_LINES = 4;
export const SIGN_LINE_LENGTH = 16;
/** How near the wayfarer must be for a signpost's writing to be drawn. */
export const SIGN_READ_RANGE = 40;

/** Trims writing to what a board holds: four lines of sixteen characters, with control characters dropped. */
export function tidySignText(text: string): string[] {
  const lines = text.replace(/\r/g, "").split("\n").slice(0, SIGN_LINES).map((line) => [...line.replace(/[\u0000-\u001f\u007f]/g, "")].slice(0, SIGN_LINE_LENGTH).join("").trimEnd());
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}
