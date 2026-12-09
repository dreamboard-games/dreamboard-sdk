import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PerformanceMetricSink } from "./measure.js";
import type { SourceFile } from "./source-types.js";
import { assertSourcePath } from "./sources.js";

export type CompilerWorkspaceContext = {
  target: "runtime" | "ui";
  phaseMetricSink?: PerformanceMetricSink;
};

export interface PreparedCompilerWorkspace {
  rootDir: string;
  sourceDir: string;
  outputDir: string;
  tsConfigPath: string;
  tsBuildInfoPath: string;
  target: CompilerWorkspaceContext["target"];
}

export interface CompilerWorkspaceManager {
  prepareWorkspace(input: {
    context: CompilerWorkspaceContext;
    files: SourceFile[];
    tsConfigFileName: string;
  }): Promise<PreparedCompilerWorkspace>;
}

// Each target gets its own filtered source tree. Only the installed dependencies are shared.
export function localWorkspace(
  scratch: string,
  nodeModulesDir: string,
): CompilerWorkspaceManager {
  return {
    async prepareWorkspace({ context: { target }, files, tsConfigFileName }) {
      const rootDir = path.join(scratch, target);
      const sourceDir = path.join(rootDir, "src");
      const outputDir = path.join(rootDir, "out");
      await mkdir(outputDir, { recursive: true });
      await symlink(
        nodeModulesDir,
        path.join(rootDir, "node_modules"),
        "junction",
      );
      for (const file of files) {
        assertSourcePath(file.path);
        const name = path.join(sourceDir, file.path);
        await mkdir(path.dirname(name), { recursive: true });
        await writeFile(name, file.content);
      }
      return {
        target,
        rootDir,
        sourceDir,
        outputDir,
        tsConfigPath: path.join(rootDir, tsConfigFileName),
        tsBuildInfoPath: path.join(rootDir, "compile.tsbuildinfo"),
      };
    },
  };
}

export class WorkspacePreparationError extends Error {}
