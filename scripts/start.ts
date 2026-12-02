import { execFile, execSync } from "child_process";
import { compileMap, loadConfig, logger } from "./utils";
import * as path from "path";

function main(): void {
  const config = loadConfig();

  const devRaces = ["human", "orc", "undead", "nightelf"];
  let luaPrelude = "";
  if (config.devRace) {
    const race = config.devRace.toLowerCase();
    if (!devRaces.includes(race)) {
      throw new Error(
        `Unknown devRace "${config.devRace}", use one of: ${devRaces.join(", ")}`,
      );
    }
    logger.info(`Starting as ${race} (devRace)`);
    luaPrelude = `DEV_RACE = "${race}"\n`;
  }
  if (config.devSkipIntro) {
    logger.info("Skipping the transport intro (devSkipIntro)");
    luaPrelude += "DEV_SKIP_INTRO = true\n";
  }

  const filename = path.resolve(
    compileMap(config.mapPath, config.outDir, config.minifyScript, luaPrelude),
  );

  logger.info(`Launching map "${filename.replace(/\\/g, "/")}"...`);

  if (config.gameExecutable === undefined) {
    throw new Error(
      "Unable to start map without any 'gameExecutable' configured",
    );
  }

  if (config.winePath) {
    const wineFilename = `"Z:${filename}"`;
    const prefix = config.winePrefix ? `WINEPREFIX=${config.winePrefix}` : "";
    execSync(
      `${prefix} ${config.winePath} "${config.gameExecutable}" ${["-loadfile", wineFilename, ...config.launchArgs].join(" ")}`,
      { stdio: "ignore" },
    );
  } else {
    execFile(
      config.gameExecutable,
      ["-loadfile", filename, ...config.launchArgs],
      (err: any, stdout: string, stderr: string) => {
        if (err && err.code === "ENOENT") {
          logger.error(
            `No such file or directory "${config.gameExecutable}". Make sure gameExecutable is configured properly in config.json.`,
          );
        } else if (err) {
          logger.error(`${config.gameExecutable} failed: ${stderr || stdout}`);
        }
      },
    );
  }
}

try {
  main();
} catch (err: any) {
  logger.error(err.toString());
  process.exit(1);
}
