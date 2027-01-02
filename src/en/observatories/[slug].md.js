// Page loader della scheda di una fonte (I-17): una pagina per ogni fonte di osservatorio.json.
import { slugArg } from "../../../scripts/dataset-page-data.mjs";
import { sourcePageData } from "../../../scripts/observatory-page-data.mjs";
import { renderSourcePage } from "../../import/pages/observatories.js";
import { emit } from "../../import/pages/page-kit.js";

emit(renderSourcePage("en", sourcePageData(slugArg())));
