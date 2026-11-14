/** Preserve CSV boundaries and neutralize text formula prefixes, including Unicode controls. */
export function csvCell(value: string | number | null) {
  let text = value === null ? '' : String(value);
  if (
    typeof value === 'string' &&
    (/^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]*[=+\-@]/u.test(
      text,
    ) ||
      /^[\t\r\n]/.test(text))
  )
    text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
