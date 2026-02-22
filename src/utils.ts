export async function loadChainsBinary(filePath: string): Promise<Uint8Array> {
  const response = await fetch(filePath);
  if (!response.ok) {
    throw new Error(`Failed to load binary data: ${response.statusText}`);
  }

  const buffer = await response.arrayBuffer();

  return new Uint8Array(buffer);
}

export function maxNameLength(names: Array<string>): number {
  let max = 0;
  for (let i = 0; i < names.length; ++i) {
    const nameLength = names[i].length;
    if (nameLength > max) {
      max = nameLength;
    }
  }

  return max;
}
