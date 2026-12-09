export interface FileInfo {
  path: string;
  content: string;
  size: number;
}

/**
 * Compiled output file
 */
export interface CompiledFile {
  name: string;
  content: string;
  sourceMap?: string;
  originalFile: string;
}

export interface SourceFile {
  path: string;
  content: string;
}

export function contentTypeForArtifactPath(path: string): string {
  if (path.endsWith(".js")) return "application/javascript";
  if (path.endsWith(".json")) return "application/json";
  if (path.endsWith(".map")) return "application/json";
  return "text/plain";
}
