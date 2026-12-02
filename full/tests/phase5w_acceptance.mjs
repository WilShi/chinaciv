// Shared Phase 5W Shanxi real Chromium acceptance.
import { stages } from "./phase5_landcover_stages/index.mjs";
import { runLandcoverAcceptance } from "./phase5_landcover_core.mjs";

const stage = stages.find(({ config }) => config.phase === "5w");
await runLandcoverAcceptance(stage.config, stage.run);
