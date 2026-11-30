import { config, run } from "./phase5_landcover_stages/phase5p.mjs";
import { runLandcoverAcceptance } from "./phase5_landcover_core.mjs";
await runLandcoverAcceptance(config, run);
