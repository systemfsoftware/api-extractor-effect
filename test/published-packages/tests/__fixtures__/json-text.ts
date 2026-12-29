export const jsonText = (value: unknown): string => {
  const text = JSON.stringify(value, null, 2)
  return text === undefined ? 'null' : text
}
