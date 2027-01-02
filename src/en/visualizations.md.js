// Page loader di /en/visualizations (I-17): template condiviso IT/EN.
import { emissionSeries, observatoryData, publishedViews, regionalIndicators, regionPaths } from "../../scripts/observatory-page-data.mjs";
import { renderVisualizationsPage } from "../import/pages/visualizations.js";
import { emit } from "../import/pages/page-kit.js";

emit(renderVisualizationsPage("en", { obs: observatoryData(), views: publishedViews(), regional: regionalIndicators(), paths: regionPaths(), emissions: emissionSeries() }));
