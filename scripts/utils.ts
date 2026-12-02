/// <reference path="./types/luamin.d.ts" />
import War3Map from "mdx-m3-viewer/dist/cjs/parsers/w3x/map";
import { createLogger, format, transports } from "winston";
import { createDiagnosticReporter, transpileProject } from "typescript-to-lua";
import { DiagnosticCategory, ExitStatus } from "typescript";
import * as luamin from "luamin";
import * as fs from "fs-extra";
import * as path from "path";

export interface ProjectConfiguration {
  // Build
  mapPath: string;
  outDir: string;
  minifyScript: boolean;

  // Run
  gameExecutable?: string;
  launchArgs: string[];
  winePath?: string;
  winePrefix?: string;
  devRace?: string;
  devSkipIntro: boolean;
}

// The file's JSON, or {} when there is no such file
function readJsonFile(fileName: string): Partial<ProjectConfiguration> {
  try {
    return JSON.parse(fs.readFileSync(fileName, "utf8"));
  } catch (err: any) {
    if (err?.code === "ENOENT") return {};
    throw err;
  }
}

function envFlag(name: string): boolean | undefined {
  const value = process.env[name];
  if (!value) return undefined;
  return value.toLowerCase() === "true" || value === "1";
}

// project-config.json, overridden by config.json, overridden by PROJECT_*
// environment variables
export function loadConfig(): ProjectConfiguration {
  const env = process.env;
  const json = {
    ...readJsonFile(env.PROJECT_CONFIG_FILE_PATH || "project-config.json"),
    ...readJsonFile("config.json"),
  };
  const mapPath = env.PROJECT_MAP_NAME ?? json.mapPath;
  if (!mapPath) throw new Error("No 'mapPath' configured");

  return {
    mapPath,
    outDir: env.PROJECT_OUT_DIR ?? json.outDir ?? "./dist",
    minifyScript:
      envFlag("PROJECT_MINIFY_SCRIPT") ?? json.minifyScript ?? false,
    gameExecutable: env.PROJECT_GAME_EXECUTABLE ?? json.gameExecutable,
    launchArgs:
      env.PROJECT_LAUNCH_ARGS_CSV?.split(",") ?? json.launchArgs ?? [],
    winePath: env.PROJECT_WINE_PATH ?? json.winePath,
    winePrefix: env.PROJECT_WINE_PREFIX ?? json.winePrefix,
    devRace: env.PROJECT_DEV_RACE ?? json.devRace,
    devSkipIntro:
      envFlag("PROJECT_DEV_SKIP_INTRO") ?? json.devSkipIntro ?? false,
  };
}

interface IMapFile {
  filePath: string;
  content: Uint8Array;
}
// Writes the map archive and returns its path
export function compileMap(
  mapPath: string,
  outDir: string,
  minifyScript: boolean,
  luaPrelude = "",
): string {
  logger.info(`Building "${mapPath}"...`);
  const war3mapLuaPath = `${mapPath}/war3map.lua`;
  if (fs.existsSync(`${mapPath}/war3map.j`))
    throw new Error(
      `Detected an unexpected war3map.j file in map, please check map options and ensure that the "Script Language" is set to "Lua" and NOT "JASS"`,
    );
  if (!fs.existsSync(war3mapLuaPath))
    throw new Error(
      `Unable to find the original lua script file "${war3mapLuaPath}"`,
    );
  const war3mapLua = fs.readFileSync(war3mapLuaPath);

  const files: IMapFile[] = fs
    .readdirSync(mapPath, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => {
      const filePath = path.join(entry.parentPath, entry.name);
      return {
        filePath: path.relative(mapPath, filePath),
        content: fs.readFileSync(filePath),
      };
    });

  logger.info("Transpiling TypeScript to Lua...");

  const reportDiagnostic = createDiagnosticReporter(true);
  const textEncoder = new TextEncoder();
  const result = transpileProject(
    "tsconfig.json",
    {
      luaBundle: "war3map.lua",
    },
    (fileName: string, data: string) => {
      let mergedLuaFiles = luaPrelude + war3mapLua.toString("utf8") + data;
      if (minifyScript) {
        logger.info(`Minifying lua script...`);
        mergedLuaFiles = luamin.minify(mergedLuaFiles);
      }

      files.push({
        filePath: path.basename(fileName),
        content: textEncoder.encode(mergedLuaFiles),
      });
    },
  );

  result.diagnostics.forEach(reportDiagnostic);
  if (
    result.diagnostics.filter((d) => d.category === DiagnosticCategory.Error)
      .length > 0
  ) {
    process.exit(
      result.emitSkipped
        ? ExitStatus.DiagnosticsPresent_OutputsSkipped
        : ExitStatus.DiagnosticsPresent_OutputsGenerated,
    );
  }

  const output = `${outDir}/${path.basename(mapPath)}`;
  createMapFromFiles(output, files);
  return output;
}

// Writes the files to a w3x archive
function createMapFromFiles(output: string, mapFiles: IMapFile[]): void {
  logger.info(`Saving map to "${output}"...`);
  try {
    const stat = fs.lstatSync(output);
    if (stat.isDirectory())
      throw new Error(
        `Unable to save map as file over existing dir with same name: "${output}"`,
      );
  } catch (err: any) {
    if (err?.code === "ENOENT") {
      fs.mkdirsSync(path.dirname(output));
    } else {
      throw err;
    }
  }

  const map = new War3Map();
  map.archive.resizeHashtable(mapFiles.length);
  for (const mapFile of mapFiles) {
    // MPQ names use backslashes; the game finds nothing in a subfolder
    // stored as war3mapImported/Templates.toc
    const imported = map.import(
      mapFile.filePath.replace(/\//g, "\\"),
      mapFile.content as unknown as ArrayBuffer,
    );
    if (!imported) {
      throw new Error(`Failed to import ${mapFile.filePath}`);
    }
  }

  // Not map.save(): it parses war3map.w3i to decide on the pre-1.31 map
  // header, and can't read the current format. Maps from 1.31 on need none.
  const result = map.archive.save();
  if (!result) {
    throw new Error("Failed to save archive.");
  }

  fs.writeFileSync(output, new Uint8Array(result));
}

/**
 * Formatter for log messages.
 */
const loggerFormatFunc = format.printf(({ level, message, timestamp }) => {
  return `[${
    String(timestamp).replace("T", " ").split(".")[0]
  }] ${level}: ${message}`;
});

/**
 * The logger object.
 */
export const logger = createLogger({
  transports: [
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.timestamp(),
        loggerFormatFunc,
      ),
    }),
    new transports.File({
      filename: "project.log",
      format: format.combine(format.timestamp(), loggerFormatFunc),
    }),
  ],
  level: process.env.LOG_LEVEL || "info",
});
