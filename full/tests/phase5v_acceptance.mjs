// Shared Phase 5V Tianjin/Hebei real Chromium acceptance.
import { stages } from "./phase5_landcover_stages/index.mjs";
import { runLandcoverAcceptance } from "./phase5_landcover_core.mjs";

const stage = stages.find(({ config }) => config.phase === "5v");
await runLandcoverAcceptance(stage.config, stage.run);
