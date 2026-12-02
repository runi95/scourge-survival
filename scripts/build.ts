import { compileMap, loadConfig, logger } from "./utils";

try {
  const config = loadConfig();
  compileMap(config.mapPath, config.outDir, config.minifyScript);
  logger.info("Build completed successfully!");
} catch (err: any) {
  logger.error(err.toString());
  process.exit(1);
}
