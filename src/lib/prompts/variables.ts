const VARIABLE_REGEX = /\{\{(\w+)\}\}/g;

export function extractVariables(text: string): string[] {
  const vars: string[] = [];
  let match;
  while ((match = VARIABLE_REGEX.exec(text)) !== null) {
    if (!vars.includes(match[1])) {
      vars.push(match[1]);
    }
  }
  return vars;
}

export function substituteVariables(
  text: string,
  values: Record<string, string>
): string {
  return text.replace(VARIABLE_REGEX, (_, name) => {
    return values[name] ?? `{{${name}}}`;
  });
}
