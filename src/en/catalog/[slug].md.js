// Page loader di /en/catalog/:slug (F1 lotto 1): template condiviso IT/EN. Le pagine
// esistono solo per gli slug di MIGRATED (src/import/i18n/routes.js).
import { datasetPageData, slugArg } from "../../../scripts/dataset-page-data.mjs";
import { renderDatasetPage } from "../../import/pages/dataset-page.js";
import { emit } from "../../import/pages/page-kit.js";

emit(renderDatasetPage("en", datasetPageData(slugArg(), "en")));
