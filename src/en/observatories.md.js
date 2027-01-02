// Page loader di /en/observatories (I-17): template condiviso IT/EN.
import { observatoryData } from "../../scripts/observatory-page-data.mjs";
import { renderObservatoriesPage } from "../import/pages/observatories.js";
import { emit } from "../import/pages/page-kit.js";

emit(renderObservatoriesPage("en", observatoryData()));
